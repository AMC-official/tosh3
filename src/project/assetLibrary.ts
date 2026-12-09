import type { Costume, Sound, Target } from "./model"
import { newId } from "./model"
import { cachedFetch, cachedFetchAlways } from "./assetCache"
import ADPCMSoundDecoder from "scratch-audio/src/ADPCMSoundDecoder"

export type AssetKind = "sprite" | "backdrop" | "costume" | "sound"

export interface AssetEntry {
  id: string
  kind: AssetKind
  name: string
  category: string
  tags: string[]
  /** Thumbnail URL (asset CDN) or empty for sounds. */
  thumb: string
  /** Direct CDN URL for previewing (sounds). */
  previewUrl?: string
  /** Whether this sound is ADPCM-compressed (needs decoding). */
  adpcm?: boolean
  /** Builds a fresh copy of the asset (fetches the file from Scratch's CDN). */
  make: () => Promise<Costume | Sound | Target>
}

export const ASSET_CDN = "https://assets.scratch.mit.edu/internalapi/asset"
export const LIBRARY_CDN = "https://cdn.jsdelivr.net/npm/scratch-gui@5.3.0/dist/libraries"

const assetCache = new Map<string, string>()

const TRADEMARKED_PREFIXES = ["cat", "giga", "gobo", "nano", "pico", "tera"]
function isTrademarkedName(name: string): boolean {
  const n = (name || "").toLowerCase()
  return TRADEMARKED_PREFIXES.some(p => n.startsWith(p))
}

function mimeFor(md5ext: string): string {
  const ext = md5ext.split(".").pop()?.toLowerCase() || ""
  if (ext === "svg") return "image/svg+xml"
  if (ext === "png") return "image/png"
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg"
  if (ext === "gif") return "image/gif"
  if (ext === "wav") return "audio/wav"
  if (ext === "mp3") return "audio/mpeg"
  if (ext === "ogg") return "audio/ogg"
  return "application/octet-stream"
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as string)
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })
}

export async function fetchAssetDataUrl(md5ext: string): Promise<string> {
  if (assetCache.has(md5ext)) return assetCache.get(md5ext)!
  const res = await cachedFetch(`${ASSET_CDN}/${md5ext}/get/`)
  if (!res.ok) throw new Error(`Asset HTTP ${res.status} for ${md5ext}`)
  const blob = await res.blob()
  const typed = new Blob([await blob.arrayBuffer()], { type: mimeFor(md5ext) })
  const url = await blobToDataUrl(typed)
  assetCache.set(md5ext, url)
  return url
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await cachedFetchAlways(url)
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
  return res.json()
}

function costumeFromLib(e: any): () => Promise<Costume> {
  return async () => ({
    name: e.name,
    format: e.dataFormat === "svg" ? "svg" : "png",
    dataUrl: await fetchAssetDataUrl(e.md5ext),
    cx: e.rotationCenterX ?? 0,
    cy: e.rotationCenterY ?? 0,
    res: e.bitmapResolution ?? 1,
  })
}

function pcmWavRate(buf: ArrayBuffer): number {
  try { return new DataView(buf).getUint32(24, true) } catch { return 44100 }
}

async function decodeSound(e: any): Promise<Sound> {
  const res = await cachedFetch(`${ASSET_CDN}/${e.md5ext}/get/`)
  if (!res.ok) throw new Error(`Asset HTTP ${res.status}`)
  const raw = await res.arrayBuffer()
  const adpcm = e.dataFormat === "adpcm"
  if (adpcm) {
    const ctx = new AudioContext()
    try {
      const decoder = new ADPCMSoundDecoder(ctx)
      const audioBuf = await decoder.decode(raw)
      // Encode AudioBuffer to 16-bit mono PCM WAV.
      const sr = audioBuf.sampleRate
      const ch = audioBuf.getChannelData(0)
      const wav = encodePcmWav(ch, sr)
      const dataUrl = await blobToDataUrl(new Blob([wav], { type: "audio/wav" }))
      return { name: e.name, dataUrl, rate: sr, samples: ch.length }
    } finally {
      ctx.close()
    }
  }
  // PCM WAV: keep bytes, fix mime + rate from header.
  const rate = pcmWavRate(raw)
  const samples = Math.max(0, (raw.byteLength - 44) / 2)
  const typed = new Blob([raw], { type: "audio/wav" })
  const dataUrl = await blobToDataUrl(typed)
  return { name: e.name, dataUrl, rate, samples }
}

function encodePcmWav(samples: Float32Array, rate: number): ArrayBuffer {
  const buf = new ArrayBuffer(44 + samples.length * 2)
  const v = new DataView(buf)
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  str(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); str(8, "WAVE")
  str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true)
  str(36, "data"); v.setUint32(40, samples.length * 2, true)
  samples.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true))
  return buf
}

function soundFromLib(e: any): () => Promise<Sound> {
  return async () => decodeSound(e)
}

function spriteFromLib(e: any): () => Promise<Target> {
  return async () => {
    const costumes = await Promise.all(
      (e.costumes || []).map(async (c: any) => ({
        name: c.name,
        format: c.dataFormat === "svg" ? "svg" : "png",
        dataUrl: await fetchAssetDataUrl(c.md5ext),
        cx: c.rotationCenterX ?? 0,
        cy: c.rotationCenterY ?? 0,
        res: c.bitmapResolution ?? 1,
      })),
    )
    const sounds = await Promise.all(
      (e.sounds || []).map(async (s: any) => ({
        name: s.name,
        dataUrl: await fetchAssetDataUrl(s.md5ext),
        rate: s.rate ?? 44100,
        samples: s.sampleCount ?? 0,
      })),
    )
    return {
      id: newId(),
      name: e.name,
      isStage: false,
      code: "",
      vars: [],
      lists: [],
      costumes: costumes.length ? costumes : [],
      sounds,
      x: 0,
      y: 0,
      size: 100,
      direction: 90,
      rotationStyle: "all around",
      visible: true,
      current: 0,
    }
  }
}

const cache = new Map<string, AssetEntry[]>()

export async function loadLibrary(kind?: AssetKind): Promise<AssetEntry[]> {
  const key = kind || "all"
  if (cache.has(key)) return cache.get(key)!
  const out: AssetEntry[] = []
  const jobs: Promise<void>[] = []
  if (!kind || kind === "costume") {
    jobs.push((async () => {
      const data = await fetchJson<any[]>(`${LIBRARY_CDN}/costumes.json`)
      for (const e of data) {
        if (isTrademarkedName(e.name)) continue
        out.push({
          id: `costume:${e.assetId}`,
          kind: "costume",
          name: e.name,
          category: "Costumes",
          tags: e.tags || [],
          thumb: `${ASSET_CDN}/${e.md5ext}/get/`,
          make: costumeFromLib(e),
        })
      }
    })())
  }
  if (!kind || kind === "backdrop") {
    jobs.push((async () => {
      const data = await fetchJson<any[]>(`${LIBRARY_CDN}/backdrops.json`)
      for (const e of data) {
        if (isTrademarkedName(e.name)) continue
        out.push({
          id: `backdrop:${e.assetId}`,
          kind: "backdrop",
          name: e.name,
          category: "Backdrops",
          tags: e.tags || [],
          thumb: `${ASSET_CDN}/${e.md5ext}/get/`,
          make: costumeFromLib(e),
        })
      }
    })())
  }
  if (!kind || kind === "sprite") {
    jobs.push((async () => {
      const data = await fetchJson<any[]>(`${LIBRARY_CDN}/sprites.json`)
      for (const e of data) {
        if (isTrademarkedName(e.name)) continue
        const thumbMd5 = e.costumes?.[0]?.md5ext
        out.push({
          id: `sprite:${e.name}`,
          kind: "sprite",
          name: e.name,
          category: "Sprites",
          tags: e.tags || [],
          thumb: thumbMd5 ? `${ASSET_CDN}/${thumbMd5}/get/` : "",
          make: spriteFromLib(e),
        })
      }
    })())
  }
  if (!kind || kind === "sound") {
    jobs.push((async () => {
      const data = await fetchJson<any[]>(`${LIBRARY_CDN}/sounds.json`)
      for (const e of data) {
        if (isTrademarkedName(e.name)) continue
        out.push({
          id: `sound:${e.assetId}`,
          kind: "sound",
          name: e.name,
          category: "Sounds",
          tags: e.tags || [],
          thumb: "",
          previewUrl: `${ASSET_CDN}/${e.md5ext}/get/`,
          adpcm: e.dataFormat === "adpcm",
          make: soundFromLib(e),
        })
      }
    })())
  }
  await Promise.all(jobs)
  cache.set(key, out)
  return out
}

/** Every asset file URL in the library, for a full offline download. */
export async function allAssetUrls(): Promise<string[]> {
  const urls = new Set<string>()
  const add = (md5ext?: string) => { if (md5ext) urls.add(`${ASSET_CDN}/${md5ext}/get/`) }
  const jobs: Promise<void>[] = []
  jobs.push(fetchJson<any[]>(`${LIBRARY_CDN}/costumes.json`).then(d => {
    for (const e of d) if (!isTrademarkedName(e.name)) add(e.md5ext)
  }))
  jobs.push(fetchJson<any[]>(`${LIBRARY_CDN}/backdrops.json`).then(d => {
    for (const e of d) if (!isTrademarkedName(e.name)) add(e.md5ext)
  }))
  jobs.push(fetchJson<any[]>(`${LIBRARY_CDN}/sprites.json`).then(d => {
    for (const e of d) {
      if (isTrademarkedName(e.name)) continue
      for (const c of e.costumes || []) add(c.md5ext)
      for (const s of e.sounds || []) add(s.md5ext)
    }
  }))
  jobs.push(fetchJson<any[]>(`${LIBRARY_CDN}/sounds.json`).then(d => {
    for (const e of d) if (!isTrademarkedName(e.name)) add(e.md5ext)
  }))
  await Promise.all(jobs)
  return [...urls]
}

/** @deprecated kept for compatibility; use loadLibrary. */
export const ASSET_LIBRARY: AssetEntry[] = []

export function kindCategory(k: AssetKind): string {
  return k === "sprite" ? "Sprites" : k === "backdrop" ? "Backdrops" : k === "costume" ? "Costumes" : "Sounds"
}
export const ASSET_CATEGORIES = ["All", "Costumes", "Backdrops", "Sprites", "Sounds"]
