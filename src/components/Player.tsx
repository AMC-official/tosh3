import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from "react"
import type { FromSandbox, LogLevel, SpritePatch, ToSandbox, Watcher } from "../sandbox/protocol"
import { FlagGlyph, Icon, PauseGlyph, PlayGlyph, StopGlyph } from "./Icons"
import { VirtualJoystick, VirtualKeyboard } from "./StageOverlays"

export interface PlayerHandle {
  run(buffer: ArrayBuffer): void
  load(buffer: ArrayBuffer): void // show the project without starting it
  stop(): void
  error(text: string): void
  info(text: string): void
  /** Engine lifecycle / state change, shown as an `engine` line in the console. */
  event(text: string): void
  warn(text: string): void
  /** Change a sprite's properties on the running VM, without reloading the project. */
  patch(name: string, props: SpritePatch): void
  /** Open any Scratch file (.sb/.sb2/.sb3) in the stage's VM and get an .sb3 back. */
  convert(buffer: ArrayBuffer): Promise<ArrayBuffer>
}
type Log = Extract<FromSandbox, { type: "log" }>
type TimedLog = Log & { id: number; at: number }
type Filter = "all" | "engine" | "output" | "issues"
interface Props {
  onReady?: () => void
  /** called by the green flag button */
  onRun(): void
  /** rendered between the stage and the console */
  middle?: ReactNode
  /** variables pinned onto the stage while the project runs */
  watchers?: Watcher[]
  /** the stage took over the screen (the phone sheet has to move above the bottom bar) */
  onFullscreen?(full: boolean): void
}

const EDITABLE = "input, textarea, select, .cm-editor, [contenteditable=true]"
const STARTUP_MS = 4000
const BUILD = Date.now() // new value on every page load -> the stage page is never served from cache
const MAX_LOGS = 600

const ENGINE: LogLevel[] = ["event", "info"]
const OUTPUT: LogLevel[] = ["say", "think"]
const ISSUES: LogLevel[] = ["warn", "error"]
const matches = (l: TimedLog, f: Filter) =>
  f === "all" ? true : f === "engine" ? ENGINE.includes(l.level) : f === "output" ? OUTPUT.includes(l.level) : ISSUES.includes(l.level)

const LEVEL_LABEL: Record<LogLevel, string> = { say: "say", think: "think", info: "info", event: "engine", warn: "warn", error: "error" }
const LEVEL_COLOR: Record<LogLevel, string> = {
  say: "text-zinc-100", think: "text-zinc-100", info: "text-zinc-400",
  event: "text-cyan-300", warn: "text-amber-300", error: "text-red-400",
}
const stamp = (at: number) => {
  const d = new Date(at)
  const p = (n: number, w = 2) => String(n).padStart(w, "0")
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`
}
const format = (l: TimedLog) => `${stamp(l.at)} ${LEVEL_LABEL[l.level].padEnd(6)} ${l.sprite ? l.sprite + ": " : ""}${l.text}`

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "all" },
  { id: "engine", label: "engine" },
  { id: "output", label: "output" },
  { id: "issues", label: "issues" },
]

const Player = forwardRef<PlayerHandle, Props>(({ onReady, onRun, middle, onFullscreen, watchers }, ref) => {
  const frame = useRef<HTMLIFrameElement>(null)
  const [logs, setLogs] = useState<TimedLog[]>([])
  const [filter, setFilter] = useState<Filter>("all")
  const [query, setQuery] = useState("")
  const [follow, setFollow] = useState(true)
  const [copied, setCopied] = useState(false)
  const seq = useRef(0)
  const [question, setQuestion] = useState<string | null>(null)
  const [values, setValues] = useState<Record<string, string>>({}) // watched variable values, by key
  const [answer, setAnswer] = useState("")
  const [running, setRunning] = useState(false) // true only once the stage confirms the flag was pressed
  const [paused, setPaused] = useState(false)
  const [booted, setBooted] = useState(false)
  const [boot, setBoot] = useState("starting stage…")
  const [stageError, setStageError] = useState<string | null>(null)
  // Strict sandbox first; if the stage never starts, retry once with allow-same-origin.
  const [relaxed, setRelaxed] = useState(false)
  const ready = useRef(onReady)
  ready.current = onReady
  const isReady = useRef(false)
  const pending = useRef<ToSandbox | null>(null)
  const consoleEnd = useRef<HTMLDivElement>(null)
  const conversions = useRef(new Map<number, { ok(b: ArrayBuffer): void; fail(e: Error): void }>())
  const convId = useRef(0)

  const post = (m: ToSandbox) => frame.current?.contentWindow?.postMessage(m, "*")
  /** Key press from an on-screen control, delivered to the project like a real key. */
  const sendKey = useCallback((key: string, isDown: boolean) => post({ type: "key", key, isDown }), [])
  const send = (m: ToSandbox) => {
    if (!isReady.current && m.type === "load") pending.current = m // deliver once the stage has booted
    else post(m)
  }
  const addLog = (level: LogLevel, text: string, sprite?: string) =>
    setLogs(l => {
      const next = [...l, { type: "log" as const, level, text, sprite, id: ++seq.current, at: Date.now() }]
      return next.length > MAX_LOGS ? next.slice(next.length - MAX_LOGS) : next
    })

  useImperativeHandle(ref, () => ({
    run(buffer) { setQuestion(null); setPaused(false); setRunning(false); send({ type: "load", buffer, autostart: true }) },
    load(buffer) { send({ type: "load", buffer, autostart: false }) },
    stop() { stop() },
    error(text) { addLog("error", text) },
    info(text) { addLog("info", text) },
    event(text) { addLog("event", text) },
    warn(text) { addLog("warn", text) },
    patch(name, props) { if (isReady.current) post({ type: "patch", name, props }) },
    convert(buffer) {
      return new Promise((ok, fail) => {
        if (!isReady.current) return fail(new Error("The stage isn't ready yet. Wait for \"Stage ready\" and try again."))
        const id = ++convId.current
        const timer = setTimeout(() => { conversions.current.delete(id); fail(new Error("Converting took too long.")) }, 90_000)
        conversions.current.set(id, { ok: b => { clearTimeout(timer); ok(b) }, fail: e => { clearTimeout(timer); fail(e) } })
        post({ type: "convert", id, buffer })
      })
    },
  }))

  useEffect(() => {
    const h = (e: MessageEvent<FromSandbox>) => {
      if (e.source !== frame.current?.contentWindow) return
      const m = e.data
      if (m.type === "status") setBoot(m.text)
      else if (m.type === "ready") {
        isReady.current = true
        setBooted(true); setStageError(null); setBoot("ready")
        // first boot: the queued project is the initial load. A later boot (sandbox retry)
        // has nothing queued, so ask the host to send the current project again.
        if (pending.current) { post(pending.current); pending.current = null }
        else ready.current?.()
        post({ type: "watch", vars: watching.current })
      } else if (m.type === "started") setRunning(true)
      else if (m.type === "converted") { conversions.current.get(m.id)?.ok(m.buffer); conversions.current.delete(m.id) }
      else if (m.type === "convertError") { conversions.current.get(m.id)?.fail(new Error(m.message)); conversions.current.delete(m.id) }
      else if (m.type === "log") {
        addLog(m.level, m.text, m.sprite)
        if (m.level === "error" && !isReady.current) setStageError(m.text) // keep boot failures visible
      } else if (m.type === "values") {
        const next: Record<string, string> = {}
        m.values.forEach(v => { next[v.key] = v.text })
        setValues(next)
      } else if (m.type === "ask") { setQuestion(m.question); setAnswer("") }
    }
    window.addEventListener("message", h)
    return () => window.removeEventListener("message", h)
  }, [])

  // the pinned variables, kept in a ref so the stage can be told at any time
  const watching = useRef<Watcher[]>(watchers ?? [])
  watching.current = watchers ?? []
  useEffect(() => {
    if (isReady.current) post({ type: "watch", vars: watching.current })
  }, [watchers])

  // watchdog: no "ready" from the stage -> fall back once, then report
  useEffect(() => {
    isReady.current = false
    setBooted(false)
    const t = setTimeout(() => {
      if (isReady.current) return
      if (!relaxed) {
        addLog("info", "Stage didn't start in strict sandbox mode; retrying with a same-origin sandbox…")
        setRelaxed(true)
      } else {
        setStageError(s => s ?? `The stage did not start (last step: ${boot}).`)
      }
    }, STARTUP_MS)
    return () => clearTimeout(t)
  }, [relaxed])

  // forward the keyboard to the project (unless you're typing in the editor or a field)
  useEffect(() => {
    const k = (isDown: boolean) => (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.(EDITABLE)) return
      post({ type: "key", key: e.key, isDown })
    }
    const down = k(true), up = k(false)
    window.addEventListener("keydown", down)
    window.addEventListener("keyup", up)
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up) }
  }, [])

  useEffect(() => { if (follow) consoleEnd.current?.scrollIntoView({ block: "nearest" }) }, [logs, follow])

  function stop() { post({ type: "stop" }); setQuestion(null); setRunning(false); setPaused(false) }
  const togglePause = () => { post({ type: paused ? "resume" : "pause" }); setPaused(p => !p) }
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    post({ type: "answer", text: answer })
    setQuestion(null)
  }

  // ---- fullscreen: the Fullscreen API where it exists (desktop, Android), a fixed overlay where it does not (iOS Safari)
  const box = useRef<HTMLDivElement>(null)
  const [nativeFs, setNativeFs] = useState(false)
  const [cssFs, setCssFs] = useState(false)
  const [showKeys, setShowKeys] = useState(false)
  const [showPad, setShowPad] = useState(false)
  const full = nativeFs || cssFs
  useEffect(() => { onFullscreen?.(full) }, [full, onFullscreen])

  useEffect(() => {
    const sync = () => setNativeFs(!!document.fullscreenElement)
    document.addEventListener("fullscreenchange", sync)
    sync()
    return () => document.removeEventListener("fullscreenchange", sync)
  }, [])

  // the CSS fallback has no Escape handling of its own
  useEffect(() => {
    if (!cssFs) return
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setCssFs(false) }
    window.addEventListener("keydown", esc)
    return () => window.removeEventListener("keydown", esc)
  }, [cssFs])

  const toggleFull = async () => {
    if (nativeFs) { await document.exitFullscreen?.().catch(() => { }); return }
    if (cssFs) { setCssFs(false); return }
    const el = box.current
    if (!el?.requestFullscreen) { setCssFs(true); return }
    try { await el.requestFullscreen() } catch { setCssFs(true) }
  }

  const shown = logs.filter(l => matches(l, filter) && (!query.trim() || `${l.sprite ?? ""} ${l.text}`.toLowerCase().includes(query.trim().toLowerCase())))
  const count = (f: Filter) => logs.reduce((n, l) => n + (matches(l, f) ? 1 : 0), 0)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shown.map(format).join("\n"))
      setCopied(true)
      setTimeout(() => setCopied(false), 1200)
    } catch { addLog("warn", "Could not copy the console (the browser blocked clipboard access).") }
  }

  // Fullscreen (the Fullscreen API on desktop and Android, the fixed overlay on
  // iOS Safari) takes the box out of the app layout, so the safe-area padding on
  // the root no longer reaches it: its toolbar and canvas would sit under the
  // Android status bar and the gesture bar. Pad the box itself instead. The
  // padding stays inside the element, so the black background still paints the
  // strip and nothing shows through it.
  const fsPad = {
    paddingTop: "var(--safe-top)",
    paddingRight: "var(--safe-right)",
    paddingBottom: "var(--safe-bottom)",
    paddingLeft: "var(--safe-left)",
  }
  const ctl = "flex h-8 w-8 items-center justify-center rounded-md hover:bg-neutral-100 active:bg-neutral-200"
  const state = stageError ? "Stage failed" : !booted ? `Starting stage… (${boot})` : paused ? "Paused" : running ? "Running" : "Stage ready"
  return (
    <div className="flex flex-col gap-2">
      <div
        ref={box}
        className={full ? `flex min-h-0 flex-col bg-black ${cssFs ? "fixed inset-0 z-[60]" : ""}` : "flex flex-col gap-2"}
        style={full ? fsPad : undefined}
      >
      <div className={`flex items-center justify-between gap-2 border border-b-0 border-neutral-300 bg-surface px-2 py-1 ${full ? "border-x-0 border-t-0" : "rounded-t-lg"}`}>
        <span className={`min-w-0 truncate text-xs ${stageError ? "font-medium text-red-600" : "text-neutral-500"}`}>{state}</span>
        <div className="flex shrink-0 items-center gap-1">
          <button className={ctl} title="Green flag" onClick={onRun}><FlagGlyph className="h-5 w-5" color={running ? "#1BB51D" : "#FF9340"} /></button>
          <button className={ctl} title={paused ? "Resume" : "Pause"} onClick={togglePause}>
            {paused ? <PlayGlyph className="h-5 w-5" /> : <PauseGlyph className="h-5 w-5" />}
          </button>
          <button className={ctl} title="Stop" onClick={stop}><StopGlyph className="h-5 w-5" /></button>
          <span className="mx-0.5 h-5 w-px bg-neutral-200" aria-hidden="true" />
          <button
            className={`${ctl} lg:hidden ${showKeys ? "bg-violet-100 text-violet-700" : ""}`}
            title={showKeys ? "Hide the on-screen keys" : "On-screen keys (for game testing)"}
            aria-label="On-screen keys" aria-pressed={showKeys} onClick={() => setShowKeys(v => !v)}
          ><Icon name="keyboard" className="h-5 w-5" /></button>
          <button
            className={`${ctl} lg:hidden ${showPad ? "bg-violet-100 text-violet-700" : ""}`}
            title={showPad ? "Hide the virtual joystick" : "Virtual joystick (for game testing)"}
            aria-label="Virtual joystick" aria-pressed={showPad} onClick={() => setShowPad(v => !v)}
          ><Icon name="gamepad" className="h-5 w-5" /></button>
          <button
            className={ctl} title={full ? "Exit fullscreen" : "Fullscreen"}
            aria-label={full ? "Exit fullscreen" : "Fullscreen"} aria-pressed={full} onClick={toggleFull}
          ><Icon name={full ? "compress" : "expand"} className="h-5 w-5" /></button>
        </div>
      </div>
      {stageError && !full && (
        <div className="-mt-2 rounded-b border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700">
          {stageError}{" "}
          <a className="underline" href={`${import.meta.env.BASE_URL}sandbox/index.html`} target="_blank" rel="noreferrer">Open the stage page</a> to see its own error output.
        </div>
      )}
      <div className={`relative ${full ? "flex min-h-0 flex-1 items-center justify-center overflow-hidden" : ""}`}>
        <iframe
          key={relaxed ? "relaxed" : "strict"}
          ref={frame}
          title="stage"
          sandbox={relaxed ? "allow-scripts allow-same-origin" : "allow-scripts"}
          allow="autoplay"
          src={`${import.meta.env.BASE_URL}sandbox/index.html?v=${BUILD}`}
          className={full
            ? "h-full w-full border-0 bg-black"
            : `-mt-2 aspect-[4/3] h-auto w-full max-w-[480px] border border-neutral-300 bg-surface shadow-sm ${stageError ? "rounded" : "rounded-b-lg"}`}
        />
        {showKeys && <VirtualKeyboard onKey={sendKey} onClose={() => setShowKeys(false)} />}
        {showPad && <VirtualJoystick onKey={sendKey} onClose={() => setShowPad(false)} />}
        {/* the pinned variables, drawn over the stage like Scratch's monitors */}
        {(watchers?.length ?? 0) > 0 && (
          <div className="pointer-events-none absolute left-1 top-1 flex max-w-[70%] flex-col items-start gap-1">
            {watchers!.map(w => (
              <div key={w.key} className="flex max-w-full items-center gap-1 rounded-md bg-orange-500/90 px-1.5 py-0.5 text-xs text-white shadow">
                <span className="max-w-[8rem] truncate opacity-90">{w.label}</span>
                <span className="font-semibold tabular-nums">{values[w.key] || "0"}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      </div>
      {middle}
      {question !== null && (
        <form onSubmit={submit} className="flex gap-2 rounded border border-blue-300 bg-blue-50 p-2">
          <span className="self-center text-sm">{question}</span>
          <input autoFocus value={answer} onChange={e => setAnswer(e.target.value)} className="min-w-0 flex-1 rounded border px-2 py-1 text-sm" />
          <button className="rounded bg-blue-600 px-3 text-sm text-white">OK</button>
        </form>
      )}
      <div className="overflow-hidden rounded border border-zinc-700 bg-zinc-900 text-zinc-100">
        <div className="flex flex-wrap items-center gap-1 border-b border-zinc-700 px-2 py-1 text-[11px]">
          <span className="mr-1 font-semibold text-zinc-300">Console</span>
          {FILTERS.map(f => (
            <button
              key={f.id} onClick={() => setFilter(f.id)} title={`Show ${f.label} lines`}
              className={`rounded px-1.5 py-0.5 ${filter === f.id ? "bg-zinc-700 text-zinc-100" : "text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"}`}
            >{f.label} <span className="text-zinc-500">{count(f.id)}</span></button>
          ))}
          <input
            value={query} onChange={e => setQuery(e.target.value)} placeholder="filter…" aria-label="Filter console lines"
            className="ml-auto w-24 rounded bg-zinc-800 px-1.5 py-0.5 text-[11px] text-zinc-200 outline-none placeholder:text-zinc-500"
          />
          <button onClick={copy} title="Copy the visible lines" aria-label="Copy console" className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200">
            <Icon name="copy" className="h-3.5 w-3.5" />
          </button>
          {copied && <span className="text-emerald-400">copied</span>}
          <button onClick={() => setFollow(f => !f)} title={follow ? "Stop auto-scrolling" : "Follow new lines"} aria-label="Toggle auto-scroll"
            className={`rounded p-1 ${follow ? "text-zinc-200" : "text-zinc-600"} hover:bg-zinc-800`}>
            <Icon name="down" className="h-3.5 w-3.5" />
          </button>
          {logs.length > 0 && (
            <button onClick={() => setLogs([])} title="Clear console" aria-label="Clear console" className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200">
              <Icon name="trash" className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <div className="h-40 overflow-auto p-2 font-mono text-xs">
          {logs.length === 0 && <span className="text-zinc-500">console — script events, state changes and errors appear here</span>}
          {logs.length > 0 && shown.length === 0 && <span className="text-zinc-500">no lines match this filter</span>}
          {shown.map(l => (
            <div key={l.id} className="flex items-start gap-1.5">
              <span className="shrink-0 text-zinc-600">{stamp(l.at)}</span>
              <span className={`w-12 shrink-0 uppercase ${LEVEL_COLOR[l.level]}`}>{LEVEL_LABEL[l.level]}</span>
              {(l.level === "say" || l.level === "think") && <Icon name={l.level === "say" ? "bubble" : "think"} className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-300" />}
              <span className={`min-w-0 whitespace-pre-wrap break-words ${LEVEL_COLOR[l.level]}`}>{l.sprite ? `${l.sprite}: ` : ""}{l.text}</span>
            </div>
          ))}
          <div ref={consoleEnd} />
        </div>
      </div>
    </div>
  )
})
export default Player
