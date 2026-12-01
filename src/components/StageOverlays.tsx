import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react"
import { Icon } from "./Icons"
import { useDraggable } from "./use-draggable"

/** Send a key press to the project (the stage forwards it to the Scratch VM). */
export type KeySink = (key: string, isDown: boolean) => void

/** One key on the pad. `key` is what the project receives; `label` is what you see. */
interface KeyDef {
  id: string
  label: string
  key: string
  /** grid preset: how many columns a wide key takes */
  span?: number
  /** d-pad preset: explicit cell (a CSS grid line, so "1 / -1" spans the row) */
  col?: string
  row?: number
}

type PresetId = "grid" | "dpad" | "row" | "symbols"

interface Preset {
  id: PresetId
  name: string
  cols: number
  keys: KeyDef[]
}

const MOVE: KeyDef[] = [
  { id: "up", label: "↑", key: "ArrowUp" },
  { id: "left", label: "←", key: "ArrowLeft" },
  { id: "down", label: "↓", key: "ArrowDown" },
  { id: "right", label: "→", key: "ArrowRight" },
]

const PRESETS: Preset[] = [
  {
    id: "grid", name: "Grid", cols: 4, keys: [
      { id: "w", label: "W", key: "w" }, { id: "a", label: "A", key: "a" },
      { id: "s", label: "S", key: "s" }, { id: "d", label: "D", key: "d" },
      ...MOVE,
      { id: "space", label: "Space", key: " ", span: 2 },
      { id: "enter", label: "Enter", key: "Enter", span: 2 },
    ],
  },
  {
    id: "dpad", name: "D-pad", cols: 3, keys: [
      { id: "up", label: "↑", key: "ArrowUp", col: "2", row: 1 },
      { id: "left", label: "←", key: "ArrowLeft", col: "1", row: 2 },
      { id: "right", label: "→", key: "ArrowRight", col: "3", row: 2 },
      { id: "down", label: "↓", key: "ArrowDown", col: "2", row: 3 },
      { id: "space", label: "Space", key: " ", col: "1 / 3", row: 4 },
      { id: "enter", label: "Enter", key: "Enter", col: "3 / -1", row: 4 },
    ],
  },
  {
    id: "row", name: "Row", cols: 0, keys: [{ id: "w", label: "W", key: "w" }, ...MOVE, { id: "space", label: "Space", key: " " }, { id: "enter", label: "Enter", key: "Enter" }],
  },
  {
    // Scratch's key hat matches any single character, so punctuation works even though the
    // block palette doesn't offer it: - = ; ' , . / ? ! and digits.
    id: "symbols", name: "Sym", cols: 4, keys: [
      { id: "dash", label: "-", key: "-" }, { id: "equals", label: "=", key: "=" },
      { id: "semi", label: ";", key: ";" }, { id: "quote", label: "'", key: "'" },
      { id: "comma", label: ",", key: "," }, { id: "dot", label: ".", key: "." },
      { id: "slash", label: "/", key: "/" }, { id: "question", label: "?", key: "?" },
      { id: "bang", label: "!", key: "!" }, { id: "zero", label: "0", key: "0" },
      { id: "one", label: "1", key: "1" }, { id: "two", label: "2", key: "2" },
    ],
  },
]

/** Scratch only reacts to single characters, space, enter and the four arrows. */
function isScratchKey(key: string): boolean {
  return key === " " || key.length === 1 || /^(Enter|Arrow(Up|Down|Left|Right))$/.test(key)
}

/** Accept what people type ("space", "up", "arrowup") and turn it into the key the VM expects. */
function normalizeKey(input: string): string {
  if (input === " ") return " "
  const raw = input.trim()
  if (!raw) return ""
  const low = raw.toLowerCase()
  if (low === "space") return " "
  if (low === "enter" || low === "return") return "Enter"
  if (low === "up" || low === "arrowup" || low === "up arrow") return "ArrowUp"
  if (low === "down" || low === "arrowdown" || low === "down arrow") return "ArrowDown"
  if (low === "left" || low === "arrowleft" || low === "left arrow") return "ArrowLeft"
  if (low === "right" || low === "arrowright" || low === "right arrow") return "ArrowRight"
  return raw
}

/** Label shown for a key name when you don't type one yourself. */
function autoLabel(key: string): string {
  if (!key) return "?"
  if (key === " ") return "Space"
  if (key === "Enter") return "Enter"
  if (key === "ArrowUp") return "↑"
  if (key === "ArrowDown") return "↓"
  if (key === "ArrowLeft") return "←"
  if (key === "ArrowRight") return "→"
  return key.length === 1 ? key.toUpperCase() : key
}

type Overrides = Partial<Record<PresetId, Record<string, { label?: string; key?: string }>>>
interface Saved { preset: PresetId; overrides: Overrides }
const STORE_KEY = "tosh3-stage-keys"

function load(): Saved {
  try {
    const raw = localStorage.getItem(STORE_KEY)
    if (raw) {
      const v = JSON.parse(raw) as Saved
      if (v && PRESETS.some(p => p.id === v.preset)) return { preset: v.preset, overrides: v.overrides ?? {} }
    }
  } catch { /* storage blocked or corrupt -> defaults */ }
  return { preset: "grid", overrides: {} }
}

/* ---- size + opacity, shared by both overlays ---- */
interface Look { scale: number; opacity: number }
const LOOK_KEY = "tosh3-overlay-look"
const OPACITIES = [1, 0.75, 0.5, 0.25, 0]

function loadLook(id: string): Look {
  try {
    const raw = localStorage.getItem(`${LOOK_KEY}:${id}`)
    if (raw) {
      const v = JSON.parse(raw) as Look
      const scale = Math.min(1.8, Math.max(0.6, Number(v.scale) || 1))
      const opacity = Math.min(1, Math.max(0, Number.isFinite(v.opacity) ? Number(v.opacity) : 1))
      // reopening a panel that was left invisible should bring it back
      return { scale, opacity: opacity < 0.05 ? 1 : opacity }
    }
  } catch { /* storage blocked */ }
  return { scale: 1, opacity: 1 }
}

function useLook(id: string) {
  const [look, setLook] = useState<Look>(() => loadLook(id))
  const grip = useRef<{ pointer: number; start: number; scale: number } | null>(null)

  useEffect(() => {
    try { localStorage.setItem(`${LOOK_KEY}:${id}`, JSON.stringify(look)) } catch { /* storage blocked */ }
  }, [id, look])

  const gripProps = {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      e.preventDefault(); e.stopPropagation()
      try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* not capturable */ }
      grip.current = { pointer: e.pointerId, start: e.clientX + e.clientY, scale: look.scale }
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const g = grip.current
      if (!g || g.pointer !== e.pointerId) return
      e.preventDefault()
      const next = Math.min(1.8, Math.max(0.6, g.scale + (e.clientX + e.clientY - g.start) / 260))
      setLook(l => ({ ...l, scale: Math.round(next * 100) / 100 }))
    },
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => {
      if (grip.current?.pointer !== e.pointerId) return
      grip.current = null
      try { e.currentTarget.releasePointerCapture(e.pointerId) } catch { /* already released */ }
    },
    onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => {
      if (grip.current?.pointer !== e.pointerId) return
      grip.current = null
    },
  }

  const cycle = () => {
    const i = OPACITIES.findIndex(o => Math.abs(o - look.opacity) < 0.01)
    setLook(l => ({ ...l, opacity: OPACITIES[(i + 1) % OPACITIES.length] }))
  }

  return { look, cycle, gripProps }
}

const SHELL = "absolute z-20 select-none rounded-xl border border-white/20 bg-black/55 text-white shadow-xl backdrop-blur-sm"
const BAR = "flex items-center gap-1.5 rounded-t-xl border-b border-white/15 bg-white/10 px-2 py-1 text-[11px] font-semibold"
const CLOSE = "rounded p-0.5 text-white/70 hover:bg-white/15 hover:text-white"
const TINY = "rounded px-1.5 py-0.5 text-[10px] font-medium"

/** Diagonal grip in the corner: drag (or pinch on a phone) to resize the overlay. */
const Grip = (props: { onPointerDown(e: ReactPointerEvent<HTMLElement>): void; onPointerMove(e: ReactPointerEvent<HTMLElement>): void; onPointerUp(e: ReactPointerEvent<HTMLElement>): void; onPointerCancel(e: ReactPointerEvent<HTMLElement>): void }) => (
  <span
    role="presentation" aria-hidden="true" {...props}
    className="absolute -bottom-1.5 -right-1.5 flex h-6 w-6 cursor-nwse-resize touch-none items-end justify-end rounded-br-xl p-1 text-white/50 hover:text-white"
  >
    <svg viewBox="0 0 10 10" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round">
      <path d="M9 3 3 9M9 7l-2 2" />
    </svg>
  </span>
)

function KeyButton({ def, sink, editing, selected, onSelect }: {
  def: KeyDef; sink: KeySink; editing: boolean; selected: boolean; onSelect(id: string): void
}) {
  const [down, setDown] = useState(false)
  const press = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault(); e.stopPropagation()
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* not capturable */ }
    if (editing) { onSelect(def.id); return }
    setDown(true)
    sink(def.key, true)
  }
  const release = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault(); e.stopPropagation()
    try { e.currentTarget.releasePointerCapture(e.pointerId) } catch { /* already released */ }
    if (!down) return
    setDown(false)
    sink(def.key, false)
  }
  return (
    <button
      type="button"
      aria-label={def.label}
      aria-pressed={down}
      data-key-id={def.id}
      onPointerDown={press} onPointerUp={release} onPointerCancel={release}
      onContextMenu={e => e.preventDefault()}
      className={`w-full touch-none rounded-md border text-sm font-semibold transition-colors h-9 ${editing
        ? `border-dashed border-white/40 ${selected ? "bg-violet-500/60" : "bg-white/5 hover:bg-white/15"}`
        : `border-white/15 ${down ? "bg-white/40" : "bg-white/10 hover:bg-white/20"}`}`}
    >{def.label}</button>
  )
}

/** Grid of input keys that feeds the stage. Drag the title bar to move it, the corner to resize. */
export function VirtualKeyboard({ onKey, onClose }: { onKey: KeySink; onClose(): void }) {
  const { style, ref, handleProps } = useDraggable()
  const { look, cycle, gripProps } = useLook("keys")
  const initial = useMemo(load, [])
  const [presetId, setPresetId] = useState<PresetId>(initial.preset)
  const [overrides, setOverrides] = useState<Overrides>(initial.overrides)
  const [editing, setEditing] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const [draftLabel, setDraftLabel] = useState("")
  const [draftKey, setDraftKey] = useState("")
  const [baseLabel, setBaseLabel] = useState("") // label when the key was picked, so changing only the key renames it
  const held = useRef(new Set<string>())

  const preset = PRESETS.find(p => p.id === presetId) ?? PRESETS[0]
  const keys = preset.keys.map(k => ({ ...k, ...overrides[presetId]?.[k.id] }))

  useEffect(() => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ preset: presetId, overrides })) } catch { /* storage blocked */ }
  }, [presetId, overrides])

  const sink = useCallback<KeySink>((key, isDown) => {
    if (isDown) held.current.add(key)
    else held.current.delete(key)
    onKey(key, isDown)
  }, [onKey])
  // switching overlay off (or swapping layout) must not leave a key stuck down in the VM
  useEffect(() => () => { held.current.forEach(key => onKey(key, false)) }, [onKey])
  useEffect(() => { setSelected(null); setEditing(false) }, [presetId])

  const candidate = normalizeKey(draftKey)
  const candidateOk = isScratchKey(candidate)

  function pick(id: string) {
    const def = keys.find(k => k.id === id)
    if (!def) return
    setSelected(id)
    setDraftLabel(def.label)
    setBaseLabel(def.label)
    setDraftKey(def.key)
  }
  function save(e?: React.FormEvent) {
    e?.preventDefault()
    if (!selected || !candidateOk) return
    const typed = draftLabel.trim()
    // a label you didn't touch follows the new key (W -> z becomes Z), one you typed is kept
    const label = typed && typed !== baseLabel ? typed : autoLabel(candidate)
    setOverrides(o => ({ ...o, [presetId]: { ...o[presetId], [selected]: { key: candidate, label } } }))
    setSelected(null)
  }
  function resetKey() {
    if (!selected) return
    setOverrides(o => {
      const forPreset = { ...o[presetId] }
      delete forPreset[selected]
      return { ...o, [presetId]: forPreset }
    })
    setSelected(null)
  }
  function resetPreset() {
    setOverrides(o => ({ ...o, [presetId]: {} }))
    setSelected(null)
  }

  const summary = selected ? keys.find(k => k.id === selected) : null

  return (
    <div
      ref={ref}
      className={`${SHELL} right-2 top-2 w-[16rem] max-w-[calc(100%-1rem)]`}
      style={{ ...style, transform: `${String(style.transform ?? "")} scale(${look.scale})`, transformOrigin: "top right", opacity: look.opacity }}
    >
      <div className={`${BAR} cursor-grab active:cursor-grabbing`} {...handleProps}>
        <Icon name="keyboard" className="h-3.5 w-3.5 opacity-70" />
        <span>Keys</span>
        <button
          type="button" className={`${CLOSE} ml-auto font-normal tabular-nums`} title="Overlay opacity"
          aria-label={`Overlay opacity: ${Math.round(look.opacity * 100)}%`} onPointerDown={e => e.stopPropagation()} onClick={cycle}
        >{Math.round(look.opacity * 100)}%</button>
        <button
          type="button" className={CLOSE} aria-label={editing ? "Done editing keys" : "Edit keys"}
          title={editing ? "Done" : "Edit keys"} aria-pressed={editing}
          onPointerDown={e => e.stopPropagation()}
          onClick={() => { setEditing(v => !v); setSelected(null) }}
        ><Icon name={editing ? "check" : "settings"} className="h-3.5 w-3.5" /></button>
        <button type="button" className={CLOSE} aria-label="Hide the keys" title="Hide" onPointerDown={e => e.stopPropagation()} onClick={onClose}>
          <Icon name="close" className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex gap-1 px-1.5 pt-1.5">
        {PRESETS.map(p => (
          <button
            key={p.id} type="button" aria-pressed={p.id === presetId}
            onPointerDown={e => e.stopPropagation()} onClick={() => setPresetId(p.id)}
            className={`${TINY} flex-1 ${p.id === presetId ? "bg-violet-500/70 text-white" : "bg-white/10 text-white/70 hover:bg-white/20"}`}
          >{p.name}</button>
        ))}
      </div>

      {preset.id === "row" ? (
        <div className="flex flex-wrap gap-1 p-1.5">
          {keys.map(k => (
            <div key={k.id} className="min-w-[2.75rem] flex-1">
              <KeyButton def={k} sink={sink} editing={editing} selected={selected === k.id} onSelect={pick} />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid gap-1 p-1.5" style={{ gridTemplateColumns: `repeat(${preset.cols}, minmax(0, 1fr))` }}>
          {keys.map(k => (
            <div key={k.id} style={{ gridColumn: k.col ?? (k.span ? `span ${k.span}` : undefined), gridRow: k.row }}>
              <KeyButton def={k} sink={sink} editing={editing} selected={selected === k.id} onSelect={pick} />
            </div>
          ))}
        </div>
      )}

      {editing && (
        <div className="border-t border-white/15 p-1.5 text-[10px]">
          {summary ? (
            <form className="flex flex-col gap-1" onSubmit={save}>
              <div className="flex items-center gap-1">
                <label className="flex min-w-0 flex-1 items-center gap-1">
                  <span className="text-white/60">Label</span>
                  <input
                    value={draftLabel} onChange={e => setDraftLabel(e.target.value)} aria-label="Key label"
                    className="min-w-0 flex-1 rounded border border-white/20 bg-black/40 px-1 py-0.5 text-[11px] text-white outline-none focus:border-violet-400"
                  />
                </label>
                <label className="flex min-w-0 flex-1 items-center gap-1">
                  <span className="text-white/60">Key</span>
                  <input
                    value={draftKey} onChange={e => setDraftKey(e.target.value)} aria-label="Key name"
                    placeholder="w, space, ArrowUp, ?"
                    className="min-w-0 flex-1 rounded border border-white/20 bg-black/40 px-1 py-0.5 text-[11px] text-white outline-none focus:border-violet-400"
                  />
                </label>
              </div>
              {!candidateOk && (
                <p className="text-amber-300">Scratch only reads a single character, Space, Enter or an arrow — Shift/Tab/Esc never reach a project.</p>
              )}
              <div className="flex items-center gap-1">
                <button type="submit" disabled={!candidateOk} className={`${TINY} bg-violet-500 text-white hover:bg-violet-400 disabled:opacity-40`}>Save</button>
                <button type="button" onClick={resetKey} className={`${TINY} bg-white/10 text-white/80 hover:bg-white/20`}>Default</button>
                <button type="button" onClick={() => setSelected(null)} className={`${TINY} bg-white/10 text-white/80 hover:bg-white/20`}>Cancel</button>
                <button type="button" onClick={resetPreset} className={`${TINY} ml-auto text-white/50 hover:text-white`}>Reset layout</button>
              </div>
            </form>
          ) : (
            <p className="px-1 py-0.5 text-white/60">Tap a key to change its label or the key it sends.</p>
          )}
        </div>
      )}
      <Grip {...gripProps} />
    </div>
  )
}

const PAD = 132 // outer circle, px
const KNOB = 52
const MAX = (PAD - KNOB) / 2 // furthest the knob travels
const DEAD = 8 // ignore jitter at the centre
const THRESHOLD = MAX * 0.35

const ARROWS: { key: string; icon: "up" | "down"; rotate: string; at: string }[] = [
  { key: "ArrowUp", icon: "up", rotate: "", at: "top-1.5 left-1/2 -translate-x-1/2" },
  { key: "ArrowDown", icon: "down", rotate: "", at: "bottom-1.5 left-1/2 -translate-x-1/2" },
  { key: "ArrowLeft", icon: "up", rotate: "-rotate-90", at: "left-1 top-1/2 -translate-y-1/2" },
  { key: "ArrowRight", icon: "up", rotate: "rotate-90", at: "right-1 top-1/2 -translate-y-1/2" },
]

/** Analog thumbstick that emits arrow-key presses. Drag the title bar to move it, the corner to resize. */
export function VirtualJoystick({ onKey, onClose }: { onKey: KeySink; onClose(): void }) {
  const { style, ref, handleProps } = useDraggable()
  const { look, cycle, gripProps } = useLook("stick")
  const [knob, setKnob] = useState({ x: 0, y: 0 })
  const [dirs, setDirs] = useState<string[]>([])
  const pad = useRef<HTMLDivElement>(null)
  const grab = useRef<number | null>(null)
  const held = useRef<Set<string>>(new Set())

  const apply = useCallback((dx: number, dy: number) => {
    const len = Math.hypot(dx, dy)
    const k = len > MAX ? MAX / len : 1
    setKnob({ x: dx * k, y: dy * k })
    const next: string[] = []
    if (len > DEAD) {
      if (dy < -THRESHOLD) next.push("ArrowUp")
      if (dy > THRESHOLD) next.push("ArrowDown")
      if (dx < -THRESHOLD) next.push("ArrowLeft")
      if (dx > THRESHOLD) next.push("ArrowRight")
    }
    const now = new Set(next)
    held.current.forEach(key => { if (!now.has(key)) onKey(key, false) })
    now.forEach(key => { if (!held.current.has(key)) onKey(key, true) })
    held.current = now
    setDirs(next)
  }, [onKey])

  // releasing the stick (or hiding it) must not leave an arrow stuck down
  useEffect(() => () => { held.current.forEach(key => onKey(key, false)); held.current = new Set() }, [onKey])

  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (grab.current !== e.pointerId) return
    e.preventDefault()
    const r = pad.current?.getBoundingClientRect()
    if (!r) return
    apply(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2))
  }
  const start = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault(); e.stopPropagation()
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* not capturable */ }
    grab.current = e.pointerId
    move(e)
  }
  const end = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (grab.current !== e.pointerId) return
    grab.current = null
    try { e.currentTarget.releasePointerCapture(e.pointerId) } catch { /* already released */ }
    apply(0, 0)
  }

  return (
    <div
      ref={ref}
      className={`${SHELL} bottom-2 left-2 w-[9.5rem]`}
      style={{ ...style, transform: `${String(style.transform ?? "")} scale(${look.scale})`, transformOrigin: "bottom left", opacity: look.opacity }}
    >
      <div className={`${BAR} cursor-grab active:cursor-grabbing`} {...handleProps}>
        <Icon name="gamepad" className="h-3.5 w-3.5 opacity-70" />
        <span>Move</span>
        <button
          type="button" className={`${CLOSE} ml-auto font-normal tabular-nums`} title="Overlay opacity"
          aria-label={`Overlay opacity: ${Math.round(look.opacity * 100)}%`} onPointerDown={e => e.stopPropagation()} onClick={cycle}
        >{Math.round(look.opacity * 100)}%</button>
        <button type="button" className={CLOSE} aria-label="Hide the joystick" title="Hide" onPointerDown={e => e.stopPropagation()} onClick={onClose}>
          <Icon name="close" className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="flex justify-center p-2">
        <div
          ref={pad}
          role="group"
          aria-label="Virtual joystick — drag to send arrow keys"
          onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
          style={{ width: PAD, height: PAD, touchAction: "none" }}
          className="relative rounded-full border border-white/25 bg-white/10"
        >
          {ARROWS.map(a => (
            <Icon
              key={a.key} name={a.icon}
              className={`absolute h-4 w-4 ${a.at} ${a.rotate} ${dirs.includes(a.key) ? "opacity-100" : "opacity-40"}`}
            />
          ))}
          <div
            className={`pointer-events-none absolute left-1/2 top-1/2 rounded-full border border-white/40 ${dirs.length ? "bg-white/60" : "bg-white/35"}`}
            style={{ width: KNOB, height: KNOB, transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }}
          />
        </div>
      </div>
      <Grip {...gripProps} />
    </div>
  )
}
