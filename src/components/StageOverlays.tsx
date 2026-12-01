import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react"
import { Icon } from "./Icons"
import { useDraggable } from "./use-draggable"

/** Send a key press to the project (the stage forwards it to the Scratch VM). */
export type KeySink = (key: string, isDown: boolean) => void

/** Generic input keys, mapped onto the key names Scratch's `when key pressed` understands. */
const KEYS: { label: string; key: string; wide?: boolean }[] = [
  { label: "W", key: "w" }, { label: "A", key: "a" }, { label: "S", key: "s" }, { label: "D", key: "d" },
  { label: "↑", key: "ArrowUp" }, { label: "←", key: "ArrowLeft" }, { label: "↓", key: "ArrowDown" }, { label: "→", key: "ArrowRight" },
  { label: "Space", key: " ", wide: true }, { label: "Enter", key: "Enter", wide: true },
]

const SHELL = "absolute z-20 select-none rounded-xl border border-white/20 bg-black/55 text-white shadow-xl backdrop-blur-sm"
const BAR = "flex items-center gap-1.5 rounded-t-xl border-b border-white/15 bg-white/10 px-2 py-1 text-[11px] font-semibold"
const CLOSE = "ml-auto rounded p-0.5 text-white/70 hover:bg-white/15 hover:text-white"

function KeyButton({ k, sink }: { k: (typeof KEYS)[number]; sink: KeySink }) {
  const [down, setDown] = useState(false)
  const press = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault(); e.stopPropagation()
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* not capturable */ }
    setDown(true)
    sink(k.key, true)
  }
  const release = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault(); e.stopPropagation()
    try { e.currentTarget.releasePointerCapture(e.pointerId) } catch { /* already released */ }
    if (!down) return
    setDown(false)
    sink(k.key, false)
  }
  return (
    <button
      type="button"
      aria-label={k.label === " " ? "Space" : k.label}
      aria-pressed={down}
      onPointerDown={press} onPointerUp={release} onPointerCancel={release}
      onContextMenu={e => e.preventDefault()}
      className={`h-9 touch-none rounded-md border border-white/15 text-sm font-semibold transition-colors ${k.wide ? "col-span-2" : ""} ${down ? "bg-white/40" : "bg-white/10 hover:bg-white/20"}`}
    >{k.label}</button>
  )
}

/** Grid of generic input keys that feed the stage. Drag the title bar to move it. */
export function VirtualKeyboard({ onKey, onClose }: { onKey: KeySink; onClose(): void }) {
  const { style, handleProps } = useDraggable()
  const held = useRef(new Set<string>())
  const sink = useCallback<KeySink>((key, isDown) => {
    if (isDown) held.current.add(key)
    else held.current.delete(key)
    onKey(key, isDown)
  }, [onKey])
  // switching the overlay off must not leave a key stuck down in the VM
  useEffect(() => () => { held.current.forEach(key => onKey(key, false)) }, [onKey])

  return (
    <div className={`${SHELL} right-2 top-2 w-[16rem] max-w-[calc(100%-1rem)]`} style={style}>
      <div className={`${BAR} cursor-grab active:cursor-grabbing`} {...handleProps}>
        <Icon name="keyboard" className="h-3.5 w-3.5 opacity-70" />
        <span>Keys</span>
        <span className="text-[10px] font-normal opacity-50">drag to move</span>
        <button type="button" className={CLOSE} aria-label="Hide the keys" title="Hide" onPointerDown={e => e.stopPropagation()} onClick={onClose}>
          <Icon name="close" className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="grid grid-cols-4 gap-1 p-1.5">
        {KEYS.map(k => <KeyButton key={k.label} k={k} sink={sink} />)}
      </div>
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

/** Analog thumbstick that emits arrow-key presses. Drag the title bar to move it. */
export function VirtualJoystick({ onKey, onClose }: { onKey: KeySink; onClose(): void }) {
  const { style, handleProps } = useDraggable()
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
    <div className={`${SHELL} bottom-2 left-2 w-[9.5rem]`} style={style}>
      <div className={`${BAR} cursor-grab active:cursor-grabbing`} {...handleProps}>
        <Icon name="gamepad" className="h-3.5 w-3.5 opacity-70" />
        <span>Move</span>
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
    </div>
  )
}
