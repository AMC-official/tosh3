import { useEffect, useState } from "react"
import type { Target } from "../project/model"

import { Icon } from "./Icons"

interface Props { target: Target; onPatch(p: Partial<Target>): void; onDelete?(): void }

const box = "h-9 w-full rounded-full border border-neutral-300 bg-surface px-3 text-center text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
const label = "text-sm font-medium text-neutral-600"
const turnBtn = "flex h-9 w-9 items-center justify-center rounded-full border border-neutral-300 bg-surface text-neutral-600 hover:bg-neutral-100 active:bg-neutral-200"

/** Keep a direction inside Scratch's -179…180 range. */
const wrap = (d: number) => {
  const x = ((d % 360) + 360) % 360
  return x > 180 ? x - 360 : x
}
const round2 = (n: number) => Math.round(n * 100) / 100

/** A number field that lets you type freely (decimals, a leading minus) and applies every valid keystroke. */
const Num = ({ value, onChange, width = "w-20" }: { value: number; onChange(v: number): void; width?: string }) => {
  const [text, setText] = useState(() => String(round2(value)))
  const [focused, setFocused] = useState(false)
  useEffect(() => {
    if (!focused) setText(String(Number.isFinite(value) ? round2(value) : 0))
  }, [value, focused])
  return (
    <div className={width}>
      <input
        type="number" inputMode="decimal" className={box} value={text}
        onFocus={() => setFocused(true)}
        onBlur={() => { setFocused(false); setText(String(Number.isFinite(value) ? round2(value) : 0)) }}
        onChange={e => {
          setText(e.target.value)
          const v = parseFloat(e.target.value)
          if (Number.isFinite(v)) onChange(v)
        }}
      />
    </div>
  )
}

const Eye = ({ open }: { open: boolean }) => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
    <circle cx="12" cy="12" r="3" />
    {!open && <path d="M3 3l18 18" />}
  </svg>
)

/** Sprite properties between the stage and the console (name, position, visibility, size, direction). */
export default function SpriteInfo({ target, onPatch, onDelete }: Props) {
  if (target.isStage)
    return <div className="rounded-lg border border-neutral-200 bg-surface px-3 py-2 text-sm text-neutral-600">Stage — backdrops are in the <b>Backdrops</b> tab.</div>
  return (
    <div className="space-y-2 rounded-lg border border-neutral-200 bg-surface p-3 shadow-sm">
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <span className={label}>Sprite</span>
        <input className={`${box} min-w-[6rem] flex-1 !text-left`} value={target.name} onChange={e => onPatch({ name: e.target.value })} />
        {onDelete && !target.isStage && (
          <button
            type="button" title="Delete sprite" aria-label="Delete sprite"
            onClick={onDelete}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-red-300 bg-surface text-red-600 hover:bg-red-50 active:bg-red-100"
          ><Icon name="close" className="h-4 w-4" /></button>
        )}
        <div className="flex w-full items-center gap-3 sm:contents">
          <div className="flex items-center gap-1.5">
            <span className={`${label} flex items-center gap-1`} title="x position"><Icon name="arrowH" className="h-4 w-4" /> x</span>
            <Num value={target.x} onChange={x => onPatch({ x })} />
          </div>
          <div className="flex items-center gap-1.5">
            <span className={`${label} flex items-center gap-1`} title="y position"><Icon name="arrowV" className="h-4 w-4" /> y</span>
            <Num value={target.y} onChange={y => onPatch({ y })} />
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <span className={label}>Show</span>
        <div className="flex overflow-hidden rounded-lg border border-neutral-300">
          <button title="Visible" onClick={() => onPatch({ visible: true })} className={`px-3 py-1.5 ${target.visible ? "bg-violet-100 text-violet-700" : "text-neutral-400 hover:bg-neutral-100"}`}><Eye open /></button>
          <button title="Hidden" onClick={() => onPatch({ visible: false })} className={`border-l border-neutral-300 px-3 py-1.5 ${!target.visible ? "bg-violet-100 text-violet-700" : "text-neutral-400 hover:bg-neutral-100"}`}><Eye open={false} /></button>
        </div>
        <span className={`${label} ml-auto`}>Size</span>
        <Num value={target.size} onChange={size => onPatch({ size: Math.max(1, size) })} width="w-24" />
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <span className={label}>Direction</span>
        <Num value={target.direction} onChange={direction => onPatch({ direction: wrap(direction) })} />
        <button
          type="button" className={turnBtn} title="Turn around 180°" aria-label="Turn around 180 degrees"
          onClick={() => onPatch({ direction: wrap(target.direction + 180) })}
        ><Icon name="rotate" className="h-4 w-4" /></button>
        <button
          type="button" className={turnBtn} title="Flip left ↔ right" aria-label="Flip left to right"
          onClick={() => onPatch({ rotationStyle: "left-right", direction: target.direction >= 0 ? -90 : 90 })}
        ><Icon name="flipH" className="h-4 w-4" /></button>
        <span className="hidden text-xs text-neutral-500 sm:inline">180° turn · mirror</span>
      </div>
    </div>
  )
}
