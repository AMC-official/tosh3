import { useEffect, useRef, useState } from "react"
import { soundFromBlob } from "../project/audio"
import { uniqueName, type Sound } from "../project/model"
import { Icon } from "./Icons"

interface Props { sounds: Sound[]; onChange(s: Sound[]): void }

export default function SoundsTab({ sounds, onChange }: Props) {
  const [recording, setRecording] = useState(false)
  const [secs, setSecs] = useState(0)
  const [msg, setMsg] = useState("")
  const [playing, setPlaying] = useState<number | null>(null)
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

  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mr = new MediaRecorder(stream)
      const chunks: Blob[] = []
      mr.ondataavailable = e => e.data.size && chunks.push(e.data)
      mr.onstop = () => { stream.getTracks().forEach(t => t.stop()); add(new Blob(chunks, { type: mr.mimeType }), "recording") }
      mr.start()
      rec.current = mr; setSecs(0); setRecording(true); setMsg("")
    } catch { setMsg("Microphone unavailable or permission denied.") }
  }
  const stop = () => { rec.current?.stop(); setRecording(false) }

  const play = (i: number) => {
    audio.current?.pause()
    if (playing === i) return setPlaying(null)
    const a = new Audio(sounds[i].dataUrl)
    a.onended = () => setPlaying(null)
    a.play(); audio.current = a; setPlaying(i)
  }

  const fmt = (s: Sound) => (s.samples / s.rate).toFixed(2) + "s"
  return (
    <div className="h-full overflow-auto bg-neutral-100 p-3">
      <div className="mx-auto max-w-2xl rounded-xl border border-neutral-200 bg-surface p-4 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          {recording
            ? <button onClick={stop} className="flex items-center gap-2 rounded-full bg-red-600 px-4 py-1.5 text-sm font-medium text-white shadow"><Icon name="stopSquare" className="h-4 w-4" /> Stop recording ({secs}s)</button>
            : <button onClick={start} className="flex items-center gap-2 rounded-full bg-red-600 px-4 py-1.5 text-sm font-medium text-white shadow hover:bg-red-700"><Icon name="mic" className="h-4 w-4" /> Record</button>}
          <button onClick={() => file.current?.click()} className="flex items-center gap-2 rounded-full bg-neutral-100 px-4 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-200"><Icon name="upload" className="h-4 w-4" /> Upload sound</button>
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
            <div key={i} className="flex items-center gap-3 rounded-lg border border-neutral-200 bg-neutral-50 p-2">
              <button onClick={() => play(i)} title={playing === i ? "Stop" : "Play"} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-violet-600 text-white hover:bg-violet-700">
                <Icon name={playing === i ? "stopSquare" : "playTri"} className="h-4 w-4" />
              </button>
              <input value={s.name} onChange={e => onChange(sounds.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-medium outline-none hover:border-neutral-300 focus:border-violet-400 focus:bg-surface" />
              <span className="text-xs tabular-nums text-neutral-500">{fmt(s)}</span>
              <button onClick={() => { audio.current?.pause(); onChange(sounds.filter((_, j) => j !== i)) }} title="Delete" className="rounded p-1 text-neutral-400 hover:bg-neutral-200 hover:text-red-600"><Icon name="close" className="h-4 w-4" /></button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
