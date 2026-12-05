import { useEffect, useRef, useState, type DragEvent } from "react"
import { editSound, soundFromBlob, type SoundEdit } from "../project/audio"
import { uniqueName, type Sound } from "../project/model"
import { droppedBackpackItem, type BackpackItem } from "../project/backpack"
import { Icon } from "./Icons"

interface Props {
  sounds: Sound[]
  onChange(s: Sound[]): void
  /** Save this sound into the backpack. */
  onSaveToBackpack(s: Sound): void
  /** A backpack entry dropped on the sound list. */
  onDropBackpack?(item: BackpackItem): void
  /** Open the asset library filtered to sounds. */
  onOpenLibrary?(): void
}

const EDIT_LABEL: Record<SoundEdit, string> = { trim: "Trim silence", fadeIn: "Fade in", fadeOut: "Fade out" }

export default function SoundsTab({ sounds, onChange, onSaveToBackpack, onDropBackpack, onOpenLibrary }: Props) {
  const [over, setOver] = useState(false)
  const [recording, setRecording] = useState(false)
  const [secs, setSecs] = useState(0)
  const [msg, setMsg] = useState("")
  const [playing, setPlaying] = useState<number | null>(null)
  const [busy, setBusy] = useState<number | null>(null) // the sound being edited
  const rec = useRef<MediaRecorder | null>(null)
  const audio = useRef<HTMLAudioElement | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const latest = useRef(sounds)
  latest.current = sounds

  useEffect(() => {
    if (!recording) return
    const t = setInterval(() => setSecs(s => s + 1), 1000)
    return () => clearInterval(t)
  }, [recording])
  useEffect(() => () => { audio.current?.pause(); rec.current?.state === "recording" && rec.current.stop() }, [])

  const add = async (blob: Blob, base: string) => {
    try {
      const s = await soundFromBlob(blob, uniqueName(base, latest.current.map(x => x.name)))
      onChange([...latest.current, s]); setMsg("")
    } catch { setMsg("Couldn't decode that audio.") }
  }

  /** Why a recording could not start, in words you can act on. */
  const refused = (e: unknown) => {
    // A page that is not a secure context has no getUserMedia at all, which is
    // the one web-only failure: recording needs HTTPS or localhost.
    if (!navigator.mediaDevices?.getUserMedia)
      return "Recording needs a secure page. Open tosh3 over HTTPS (or localhost), not plain HTTP."
    const name = (e as { name?: string } | null)?.name
    if (name === "NotAllowedError" || name === "SecurityError")
      return "The microphone is blocked. Allow it when asked (Android: Settings then Apps then tosh3 then Permissions), then try again."
    if (name === "NotFoundError" || name === "OverconstrainedError") return "This device has no microphone to record from."
    if (name === "NotReadableError") return "Another app is using the microphone. Close it and try again."
    return "Microphone unavailable or permission denied."
  }

  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mr = new MediaRecorder(stream)
      const chunks: Blob[] = []
      mr.ondataavailable = e => e.data.size && chunks.push(e.data)
      mr.onstop = () => { stream.getTracks().forEach(t => t.stop()); add(new Blob(chunks, { type: mr.mimeType }), "recording") }
      mr.start()
      rec.current = mr; setSecs(0); setRecording(true); setMsg("")
    } catch (e) { setMsg(refused(e)) }
  }
  const stop = () => { rec.current?.stop(); setRecording(false) }

  const play = (i: number) => {
    audio.current?.pause()
    if (playing === i) return setPlaying(null)
    const a = new Audio(sounds[i].dataUrl)
    a.onended = () => setPlaying(null)
    a.play(); audio.current = a; setPlaying(i)
  }

  /** Trim, fade in or fade out a sound in place; the name stays the same. */
  const edit = async (i: number, op: SoundEdit) => {
    setBusy(i); setMsg("")
    try {
      const next = await editSound(latest.current[i], op)
      onChange(latest.current.map((s, j) => (j === i ? { ...next, name: s.name } : s)))
    } catch { setMsg(`Couldn't ${EDIT_LABEL[op].toLowerCase()} that sound.`) } finally { setBusy(null) }
  }

  const fmt = (s: Sound) => (s.samples / s.rate).toFixed(2) + "s"
  const tool = "rounded px-1.5 py-1 text-[11px] font-medium text-neutral-500 hover:bg-neutral-200 hover:text-violet-700 disabled:cursor-not-allowed disabled:opacity-40"
  return (
    <div
      data-backpack-zone="sounds"
      onDragOver={(e: DragEvent) => { if (droppedBackpackItem(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; setOver(true) } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e: DragEvent) => { const it = droppedBackpackItem(e); if (!it) return; e.preventDefault(); setOver(false); onDropBackpack?.(it) }}
      className="h-full overflow-auto bg-neutral-100 p-3"
    >
      <div className={`mx-auto max-w-2xl rounded-xl border bg-surface p-4 shadow-sm ${over ? "border-violet-500 ring-2 ring-violet-300" : "border-neutral-200"}`}>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {recording
            ? <button onClick={stop} className="flex items-center gap-2 rounded-full bg-red-600 px-4 py-1.5 text-sm font-medium text-white shadow"><Icon name="stopSquare" className="h-4 w-4" /> Stop recording ({secs}s)</button>
            : <button onClick={start} className="flex items-center gap-2 rounded-full bg-red-600 px-4 py-1.5 text-sm font-medium text-white shadow hover:bg-red-700"><Icon name="mic" className="h-4 w-4" /> Record</button>}
          <button onClick={() => file.current?.click()} className="flex items-center gap-2 rounded-full bg-neutral-100 px-4 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-200"><Icon name="upload" className="h-4 w-4" /> Upload sound</button>
          {onOpenLibrary && <button onClick={onOpenLibrary} className="flex items-center gap-2 rounded-full bg-neutral-100 px-4 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-200"><Icon name="library" className="h-4 w-4" /> From library</button>}
          <input ref={file} type="file" accept="audio/*" hidden onChange={e => { const f = e.target.files?.[0]; if (f) add(f, f.name.replace(/\.[^.]+$/, "") || "sound"); e.target.value = "" }} />
        </div>
        {msg && <div className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{msg}</div>}
        {!sounds.length && (
          <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-neutral-500">
            <Icon name="speaker" className="h-10 w-10 text-neutral-300" />
            No sounds yet. Record or upload one, then use <code className="rounded bg-neutral-100 px-1">play sound 'name'</code>.
          </div>
        )}
        <div className="space-y-2">
          {sounds.map((s, i) => (
            <div key={i} className="rounded-lg border border-neutral-200 bg-neutral-50 p-2">
              <div className="flex items-center gap-3">
                <button onClick={() => play(i)} title={playing === i ? "Stop" : "Play"} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-violet-600 text-white hover:bg-violet-700">
                  <Icon name={playing === i ? "stopSquare" : "playTri"} className="h-4 w-4" />
                </button>
                <input value={s.name} onChange={e => onChange(sounds.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-medium outline-none hover:border-neutral-300 focus:border-violet-400 focus:bg-surface" />
                <span className="shrink-0 text-xs tabular-nums text-neutral-500">{fmt(s)}</span>
                <button onClick={() => onSaveToBackpack(s)} title="Save to the backpack" aria-label={`Save ${s.name} to the backpack`} className="rounded p-1 text-neutral-400 hover:bg-neutral-200 hover:text-violet-600"><Icon name="backpack" className="h-4 w-4" /></button>
                <button onClick={() => { audio.current?.pause(); onChange(sounds.filter((_, j) => j !== i)) }} title="Delete" className="rounded p-1 text-neutral-400 hover:bg-neutral-200 hover:text-red-600"><Icon name="close" className="h-4 w-4" /></button>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1 pl-12">
                {(["trim", "fadeIn", "fadeOut"] as SoundEdit[]).map(op => (
                  <button
                    key={op} onClick={() => edit(i, op)} disabled={busy !== null} className={tool}
                    title={op === "trim" ? "Cut the silence at the start and the end" : op === "fadeIn" ? "Fade the start in over half a second" : "Fade the end out over half a second"}
                  >{busy === i ? "…" : EDIT_LABEL[op]}</button>
                ))}
                {busy === i && <span className="text-[11px] text-neutral-400">editing…</span>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
