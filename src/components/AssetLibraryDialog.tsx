import { useEffect, useRef, useState } from "react"
import ADPCMSoundDecoder from "scratch-audio/src/ADPCMSoundDecoder"
import type { AssetEntry, AssetKind } from "../project/assetLibrary"
import { loadLibrary, kindCategory, ASSET_CATEGORIES, allAssetUrls } from "../project/assetLibrary"
import { assetCacheStats, cachedFetch, downloadAssets, setOfflineAssets } from "../project/assetCache"
import type { AssetCacheStats } from "../project/assetCache"
import { Icon } from "./Icons"

interface Props {
  kindFilter?: AssetKind
  onAdd(entry: AssetEntry): void | Promise<void>
  onClose(): void
}

export default function AssetLibraryDialog({ kindFilter, onAdd, onClose }: Props) {
  const [entries, setEntries] = useState<AssetEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const handleClose = () => { stopAudio(); onClose() }
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState("All")
  const [adding, setAdding] = useState<string | null>(null)
  const [playing, setPlaying] = useState<string | null>(null)
  const [stats, setStats] = useState<AssetCacheStats | null>(null)
  const [downloading, setDownloading] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [downloadError, setDownloadError] = useState<string | null>(null)
  const [hideDownload, setHideDownload] = useState(false)
  const [totalAssets, setTotalAssets] = useState(0)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const sourceRef = useRef<AudioBufferSourceNode | null>(null)
  const buffersRef = useRef<Map<string, AudioBuffer>>(new Map())

  const getCtx = () => {
    if (!audioCtxRef.current) audioCtxRef.current = new AudioContext()
    return audioCtxRef.current
  }

  useEffect(() => {
    return () => {
      try { sourceRef.current?.stop() } catch {}
      audioCtxRef.current?.close()
    }
  }, [])

  const stopAudio = () => {
    try { sourceRef.current?.stop() } catch {}
    sourceRef.current = null
    setPlaying(null)
  }

  const decodeBuffer = async (entry: AssetEntry): Promise<AudioBuffer | null> => {
    if (buffersRef.current.has(entry.id)) return buffersRef.current.get(entry.id)!
    const url = entry.previewUrl
    if (!url) return null
    const ctx = getCtx()
    const res = await cachedFetch(url)
    if (!res.ok) return null
    const raw = await res.arrayBuffer()
    let buf: AudioBuffer
    if (entry.adpcm) {
      const decoder = new ADPCMSoundDecoder(ctx)
      buf = await decoder.decode(raw)
    } else {
      buf = await ctx.decodeAudioData(raw)
    }
    buffersRef.current.set(entry.id, buf)
    return buf
  }

  useEffect(() => {
    let cancelled = false
    assetCacheStats().then(s => { if (!cancelled) setStats(s) })
    allAssetUrls().then(u => { if (!cancelled) setTotalAssets(u.length) }).catch(() => {})
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    loadLibrary(kindFilter)
      .then(e => { if (!cancelled) setEntries(e) })
      .catch(e => { if (!cancelled) setError(e?.message ?? String(e)) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [kindFilter])

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") handleClose() }
    window.addEventListener("keydown", h)
    return () => window.removeEventListener("keydown", h)
  }, [onClose])

  const categories = kindFilter
    ? ["All", kindCategory(kindFilter)]
    : ASSET_CATEGORIES

  const filtered = entries.filter(e => {
    if (category !== "All" && e.category !== category) return false
    if (query.trim()) {
      const q = query.toLowerCase()
      if (!e.name.toLowerCase().includes(q) && !e.tags.some(t => t.toLowerCase().includes(q))) return false
    }
    return true
  })

  const handleDownloadAll = async () => {
    if (downloading) return
    setDownloading(true)
    setDownloadError(null)
    setProgress({ done: 0, total: 0 })
    try {
      setOfflineAssets(true)
      const urls = await allAssetUrls()
      setProgress({ done: 0, total: urls.length })
      const result = await downloadAssets(urls, (done, total) => setProgress({ done, total }))
      setStats(await assetCacheStats())
      if (result.failed > 0) setDownloadError(`${result.failed} assets could not be saved. Try again.`)
      else setHideDownload(true)
    } catch (e: any) {
      setDownloadError(e?.message ?? String(e))
    } finally {
      setDownloading(false)
    }
  }

  const missing = stats && totalAssets > 0 ? Math.max(0, totalAssets - stats.count) : 0
  const showDownload = !hideDownload && stats !== null && missing > 0 && navigator.onLine
  const mb = (n: number) => (n / (1024 * 1024)).toFixed(1)

  const handleAdd = async (entry: AssetEntry) => {
    if (adding) return
    setAdding(entry.id)
    try { await onAdd(entry) } finally { setAdding(null) }
  }

  const handlePlay = async (entry: AssetEntry) => {
    const ctx = getCtx()
    try { await ctx.resume() } catch {}
    // Stop any currently playing preview first.
    try { sourceRef.current?.stop() } catch {}
    sourceRef.current = null
    if (playing === entry.id) { setPlaying(null); return }
    setPlaying(entry.id)
    try {
      const buf = await decodeBuffer(entry)
      if (!buf) { setPlaying(null); return }
      // If user clicked another sound while decoding, abort.
      const src = ctx.createBufferSource()
      src.buffer = buf
      src.connect(ctx.destination)
      src.onended = () => { if (sourceRef.current === src) { sourceRef.current = null; setPlaying(null) } }
      sourceRef.current = src
      src.start()
    } catch {
      setPlaying(null)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={handleClose}>
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-surface shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3">
          <h2 className="text-lg font-bold text-neutral-800">Asset library (Scratch)</h2>
          <button onClick={handleClose} className="rounded-full p-1.5 text-neutral-500 hover:bg-neutral-100" aria-label="Close">
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>
        {showDownload && (
          <div className="flex flex-col gap-2 border-b border-violet-200 bg-violet-50 px-4 py-3 text-xs text-violet-800">
            <div>
              {stats!.count === 0
                ? "No assets are saved on this device. Download the whole library (about 80 MB) to use it offline."
                : `${missing} of ${totalAssets} assets are not saved. Continue the download to use the full library offline.`}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={handleDownloadAll}
                disabled={downloading}
                className="rounded bg-violet-600 px-3 py-1.5 font-medium text-white hover:bg-violet-700 disabled:opacity-60"
              >
                {downloading
                  ? progress.total > 0
                    ? `Downloading ${progress.done}/${progress.total}…`
                    : "Preparing…"
                  : stats!.count === 0
                    ? "Download all"
                    : "Continue download"}
              </button>
              <button
                onClick={() => { setOfflineAssets(false); setHideDownload(true) }}
                disabled={downloading}
                className="rounded bg-white px-3 py-1.5 font-medium text-violet-700 hover:bg-violet-100 disabled:opacity-60"
              >Not now</button>
            </div>
            {downloading && progress.total > 0 && (
              <div className="h-1 w-full overflow-hidden rounded bg-violet-200">
                <div className="h-full bg-violet-600 transition-all" style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }} />
              </div>
            )}
            {downloadError && <div className="text-red-600">{downloadError}</div>}
          </div>
        )}
        <div className="flex flex-col gap-2 border-b border-neutral-100 px-4 py-3 sm:flex-row sm:items-center">
          <input
            autoFocus
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search assets…"
            className="flex-1 rounded-lg border border-neutral-300 px-3 py-1.5 text-sm"
          />
          <div className="flex flex-wrap gap-1">
            {categories.map(c => (
              <button
                key={c}
                onClick={() => setCategory(c)}
                className={`rounded-full px-3 py-1 text-xs font-medium ${category === c ? "bg-violet-600 text-white" : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"}`}
              >{c}</button>
            ))}
          </div>
        </div>
        <div className="flex-1 overflow-auto p-4">
          {loading && (
            <div className="flex h-40 items-center justify-center text-sm text-neutral-500">Loading Scratch asset library…</div>
          )}
          {error && (
            <div className="flex h-40 flex-col items-center justify-center gap-2 text-center text-sm text-red-600">
              <div>Could not load the asset library.</div>
              <div className="text-xs text-neutral-500">{error}</div>
            </div>
          )}
          {!loading && !error && filtered.length === 0 && (
            <div className="flex h-40 items-center justify-center text-sm text-neutral-500">No assets match.</div>
          )}
          {!loading && !error && (
            <div key={`${category}|${query}`} className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5">
              {filtered.map((e, i) => (
                <div key={`${e.kind}:${e.id}:${i}`} className="relative">
                  <button
                    onClick={() => handleAdd(e)}
                    disabled={adding !== null}
                    className="group flex w-full flex-col items-center gap-1 rounded-xl border border-neutral-200 bg-neutral-50 p-2 text-center transition hover:border-violet-400 hover:bg-violet-50 disabled:opacity-50"
                    title={e.name}
                  >
                    <div className="flex h-16 w-16 items-center justify-center">
                      {e.thumb ? (
                        <img src={e.thumb} alt="" className="max-h-16 max-w-16 object-contain" loading="lazy" />
                      ) : (
                        <Icon name="speaker" className="h-8 w-8 text-violet-600" />
                      )}
                    </div>
                    <span className="w-full truncate text-xs font-medium text-neutral-700">{e.name}</span>
                    {adding === e.id && <span className="text-[10px] text-violet-600">Adding…</span>}
                  </button>
                  {e.kind === "sound" && (
                    <button
                      onClick={(ev) => { ev.stopPropagation(); handlePlay(e) }}
                      disabled={playing !== null}
                      className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-violet-600 text-white shadow hover:bg-violet-700 disabled:opacity-50"
                      title="Play sound"
                      aria-label={`Play ${e.name}`}
                    >
                      <Icon name={playing === e.id ? "minus" : "speaker"} className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="border-t border-neutral-100 px-4 py-2 text-xs text-neutral-400">
          {loading
            ? "Fetching from Scratch's CDN…"
            : `${filtered.length} of ${entries.length} assets shown · ${stats && stats.count > 0 ? `${stats.count} saved offline (${mb(stats.bytes)} MB) · ` : ""}Official Scratch assets (Creative Commons)`}
        </div>
      </div>
    </div>
  )
}
