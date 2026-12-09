import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from "react"
import { MAX_ANSWER_TEXT, MAX_LOG_TEXT, MAX_WATCHERS } from "../sandbox/protocol"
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
  /** PC only: the stage column is in its compact width. */
  smallStage?: boolean
  /** PC only: toggle the compact stage width. */
  onToggleSmallStage?(): void
}

const EDITABLE = "input, textarea, select, .cm-editor, [contenteditable=true]"
const STARTUP_MS = 4000
const BUILD = Date.now() // new value on every page load -> the stage page is never served from cache
const MAX_LOGS = 600

/**
 * The stage's classic scripts, in load order. The app fetches them with its own credentials and
 * hands them to the frame when the frame cannot load them itself: a sandboxed frame has an
 * opaque origin, so its requests carry no cookies, and a host behind a sign-in proxy answers
 * them with 403. The frame runs whatever it is sent (see public/sandbox/index.html).
 */
const STAGE_SCRIPTS: { path: string; optional?: boolean; fresh?: boolean }[] = [
  { path: "vendor/scratch-storage.js" },
  { path: "vendor/scratch-svg-renderer.js", optional: true }, // only needed to convert Scratch 2 / 1 costumes
  { path: "vendor/scratch-vm.js" },
  { path: "vendor/scratch-render.js" },
  { path: "sandbox/sandbox-main.js", fresh: true },
]
let stageSources: Promise<{ name: string; source: string }[]> | null = null
function loadStageSources() {
  if (!stageSources) {
    const base = import.meta.env.BASE_URL
    stageSources = Promise.all(STAGE_SCRIPTS.map(async ({ path, optional, fresh }) => {
      const url = `${base}${path}${fresh ? `?v=${BUILD}` : ""}`
      try {
        const r = await fetch(url, { credentials: "same-origin" })
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return { name: path, source: await r.text() }
      } catch (e) {
        if (optional) return null // the stage falls back when a script like this is missing
        throw new Error(`${path} (${e instanceof Error ? e.message : String(e)})`)
      }
    })).then(list => list.filter((s): s is { name: string; source: string } => s !== null))
    // a failed load must not be cached forever; the next attempt may well succeed
    stageSources.catch(() => { stageSources = null })
  }
  return stageSources
}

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

const Player = forwardRef<PlayerHandle, Props>(({ onReady, onRun, middle, onFullscreen, watchers, smallStage, onToggleSmallStage }, ref) => {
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
  // The stage stays in a strict `allow-scripts` sandbox: it never gets `allow-same-origin` on its
  // own, because that would hand a project the app's own origin — exactly what the sandbox exists
  // to prevent. If it never boots we reload it once; a relaxed reload is only ever a button the
  // user presses (some hosts, like preview proxies, need cookies the opaque origin cannot send).
  const [attempt, setAttempt] = useState(0)
  const [relaxed, setRelaxed] = useState(false)
  // "inject": the frame could not fetch its scripts, so this page fetches them and sends them over
  const [inject, setInject] = useState(false)
  const injectRef = useRef(inject)
  injectRef.current = inject
  const [frameLoaded, setFrameLoaded] = useState(0) // bumped by the frame's onLoad
  const sawStage = useRef(false) // the frame got far enough to send a status or a log
  const fetching = useRef(false) // the stage scripts are on their way to the frame
  const ready = useRef(onReady)
  ready.current = onReady
  const isReady = useRef(false)
  const pending = useRef<ToSandbox | null>(null)
  const consoleEnd = useRef<HTMLDivElement>(null)
  const conversions = useRef(new Map<number, { ok(b: ArrayBuffer): void; fail(e: Error): void }>())
  const convId = useRef(0)

  // targetOrigin stays "*" because the sandboxed frame has an opaque origin ("null"), which
  // postMessage cannot be addressed to directly; the frame accepts nothing but our messages.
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
      try {
      // Only the stage frame, and only from our own page or its opaque sandbox origin, may
      // report to the app: a frame that navigated elsewhere cannot talk to the console.
      if (e.source !== frame.current?.contentWindow) return
      if (e.origin !== "null" && e.origin !== window.location.origin) return
      const m = e.data as any
      if (!m || typeof m.type !== "string") return
      if (m.type === "status") { sawStage.current = true; setBoot(m.text) }
      else if (m.type === "scriptError") {
        // The frame's own requests were blocked (no cookies from an opaque origin). Fetch the
        // scripts here instead and hand them over; the frame reloads in that mode.
        if (!injectRef.current) {
          addLog("warn", `The stage couldn't load ${m.name} by itself; loading the stage scripts through the app…`)
          setInject(true)
        }
      } else if (m.type === "ready") {
        isReady.current = true
        setBooted(true); setStageError(null); setBoot("ready")
        // first boot: the queued project is the initial load. A later boot (sandbox retry)
        // has nothing queued, so ask the host to send the current project again.
        if (pending.current) { post(pending.current); pending.current = null }
        else ready.current?.()
        post({ type: "watch", vars: watching.current.slice(0, MAX_WATCHERS) })
      } else if (m.type === "started") setRunning(true)
      else if (m.type === "converted") { conversions.current.get(m.id)?.ok(m.buffer); conversions.current.delete(m.id) }
      else if (m.type === "convertError") { conversions.current.get(m.id)?.fail(new Error(m.message)); conversions.current.delete(m.id) }
      else if (m.type === "log") {
        try {
          sawStage.current = true
          const rawText = typeof (m as any).text === "string" ? (m as any).text : ""
          const text = rawText.length > MAX_LOG_TEXT ? rawText.slice(0, MAX_LOG_TEXT) + "…" : rawText
          const allowed = ["say", "think", "info", "event", "warn", "error"] as const
          const level = allowed.includes((m as any).level) ? (m as any).level : "info"
          const sprite = typeof (m as any).sprite === "string" ? (m as any).sprite.slice(0, 200) : undefined
          addLog(level, text, sprite)
          if (level === "error" && !isReady.current) setStageError(text)
        } catch { /* drop malformed log */ }
      } else if (m.type === "values") {
        try {
          const next: Record<string, string> = {}
          const vals = Array.isArray((m as any).values) ? (m as any).values : []
          vals.slice(0, MAX_WATCHERS).forEach((v: any) => {
            if (v && typeof v.key === "string") next[String(v.key)] = typeof v.text === "string" ? v.text : String(v.text ?? "")
          })
          setValues(next)
        } catch { /* drop malformed values */ }
      } else if (m.type === "ask") { setQuestion(m.question === null ? null : String(m.question).slice(0, 500)); setAnswer("") }
      } catch { /* malformed frame message dropped */ }
    }
    window.addEventListener("message", h)
    return () => window.removeEventListener("message", h)
  }, [])

  // the pinned variables, kept in a ref so the stage can be told at any time
  const watching = useRef<Watcher[]>(watchers ?? [])
  watching.current = watchers ?? []
  useEffect(() => {
    if (isReady.current) post({ type: "watch", vars: watching.current.slice(0, MAX_WATCHERS) })
  }, [watchers])

  // watchdog: nothing at all from the stage -> try the injected scripts; then reload once; then report
  useEffect(() => {
    isReady.current = false
    setBooted(false)
    sawStage.current = false
    const t = setTimeout(() => {
      if (isReady.current || fetching.current) return // still downloading the stage scripts
      if (!sawStage.current && !injectRef.current) {
        // no status, no log: the frame never got as far as running its scripts
        addLog("info", "The stage's script requests did not arrive; loading them through the app…")
        setInject(true)
      } else if (attempt === 0) {
        addLog("info", "Stage didn't start; reloading the sandbox…")
        setAttempt(1)
      } else {
        setStageError(s => s ?? `The stage did not start (last step: ${boot}).`)
      }
    }, STARTUP_MS)
    return () => clearTimeout(t)
  }, [attempt, inject, relaxed])

  // In inject mode the frame waits for these; send them once it has loaded.
  useEffect(() => {
    if (!inject || frameLoaded === 0) return
    let cancelled = false
    fetching.current = true
    loadStageSources()
      .then(scripts => { if (!cancelled) { post({ type: "origin", origin: window.location.origin }); post({ type: "boot", scripts }) } })
      .catch(e => {
        if (cancelled) return
        setStageError(`Could not load the stage scripts: ${e instanceof Error ? e.message : String(e)}`)
      })
      .finally(() => { fetching.current = false })
    return () => { cancelled = true }
  }, [inject, frameLoaded])

  // Explicit opt-in only: a same-origin sandbox is no sandbox at all, so it is offered as a
  // last resort when the strict one cannot even load its scripts, and never applied silently.
  const allowRelaxed = () => {
    addLog("warn", "Relaxed sandbox: the stage now shares this page's origin. Only do this if you trust the project.")
    setStageError(null)
    setRelaxed(true)
    setInject(false) // with cookies available again, let the frame load its own scripts
    setAttempt(0)
  }

  // forward the keyboard to the project (unless you're typing in the editor or a field)
  const heldKeys = useRef(new Set<string>())
  useEffect(() => {
    const k = (isDown: boolean) => (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.(EDITABLE)) return
      // Never leak IDE shortcuts (Ctrl/Cmd/Alt) into the running project.
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (!e.key) return
      const key = e.key
      const allowed = key.length === 1 || key === " " || key === "Space" || key === "Enter" || key.startsWith("Arrow")
      if (!allowed || key.length > 32) return
      if (isDown) heldKeys.current.add(key)
      else heldKeys.current.delete(key)
      post({ type: "key", key, isDown })
    }
    const down = k(true), up = k(false)
    window.addEventListener("keydown", down)
    window.addEventListener("keyup", up)
    const onblur = () => {
      for (const key of heldKeys.current) post({ type: "key", key, isDown: false })
      heldKeys.current.clear()
    }
    window.addEventListener("blur", onblur)
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", onblur) }
  }, [])

  useEffect(() => { if (follow) consoleEnd.current?.scrollIntoView({ block: "nearest" }) }, [logs, follow])

  function stop() { post({ type: "stop" }); setQuestion(null); setRunning(false); setPaused(false) }
  const togglePause = () => { post({ type: paused ? "resume" : "pause" }); setPaused(p => !p) }
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    post({ type: "answer", text: answer.slice(0, MAX_ANSWER_TEXT) })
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
          {onToggleSmallStage && !full && (
            <button
              className={`${ctl} max-lg:hidden`}
              title={smallStage ? "Make the stage bigger" : "Make the stage smaller"}
              aria-label={smallStage ? "Make the stage bigger" : "Make the stage smaller"}
              aria-pressed={smallStage} onClick={onToggleSmallStage}
            ><Icon name={smallStage ? "expand" : "compress"} className="h-5 w-5" /></button>
          )}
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
          {!relaxed && (
            <button
              type="button" onClick={allowRelaxed}
              title="Run the stage with allow-same-origin. Weaker isolation — use only when the strict sandbox cannot start."
              className="ml-1 underline"
            >Try a relaxed sandbox</button>
          )}
        </div>
      )}
      <div className={`relative ${full ? "flex min-h-0 flex-1 items-center justify-center overflow-hidden" : ""}`}>
        <iframe
          key={`stage-${relaxed ? "relaxed" : "strict"}-${inject ? "injected" : "self"}-${attempt}`}
          ref={frame}
          title="stage"
          sandbox={relaxed ? "allow-scripts allow-same-origin" : "allow-scripts"}
          allow="autoplay"
          onLoad={() => setFrameLoaded(n => n + 1)}
          src={`${import.meta.env.BASE_URL}sandbox/index.html?v=${BUILD}&attempt=${attempt}${inject ? "&inject=1" : ""}`}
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
