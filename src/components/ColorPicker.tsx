import { useEffect, useState } from "react"
import { hexToHsb, hsbToHex, parseHex, toHex, type HSB } from "../vector/color"
import { Icon } from "./Icons"

export const PALETTE = [
  "#000000", "#4b5563", "#9ca3af", "#ffffff", "#e5484d", "#f76808", "#ffb224", "#f5d90a",
  "#46a758", "#30a46c", "#12a594", "#0091ff", "#3e63dd", "#6e56cf", "#ab4aba", "#e93d82",
  "#8b5a2b", "#fcd9b6", "#a7f3d0", "#bae6fd",
]
const CHECKER = "repeating-conic-gradient(#cbd5e1 0% 25%, #fff 0% 50%) 0 0 / 8px 8px"

interface Props {
  /** hex like #rrggbb, or "none" */
  color: string
  /** opacity 0-1 */
  alpha: number
  onChange(color: string, alpha: number): void
}

function Slider({ label, value, bg, onChange }: { label: string; value: number; bg: string; onChange(v: number): void }) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs font-medium text-neutral-600"><span>{label}</span><span className="tabular-nums">{Math.round(value)}</span></div>
      <input type="range" min={0} max={100} step={1} value={value} onChange={e => onChange(+e.target.value)} className="hsb-slider w-full" style={{ background: bg }} />
    </div>
  )
}

/** Scratch-style colour picker: Color (hue), Saturation, Brightness and Opacity sliders, palette, hex, eyedropper. */
export default function ColorPicker({ color, alpha, onChange }: Props) {
  const none = color === "none"
  const [hsb, setHsb] = useState<HSB>(() => (none ? { h: 0, s: 0, b: 0 } : hexToHsb(color)))
  const [hex, setHex] = useState(none ? "" : color)

  // follow outside changes, but keep our own hue when the colour is grey/black (hue is undefined there)
  useEffect(() => {
    if (color === "none") return
    if (color !== hsbToHex(hsb)) setHsb(hexToHsb(color))
    setHex(color)
  }, [color])

  const apply = (next: Partial<HSB>) => {
    const n = { ...hsb, ...next }
    setHsb(n)
    const h = hsbToHex(n)
    setHex(h)
    onChange(h, alpha)
  }
  const solid = none ? hsbToHex(hsb) : color
  const rgb = parseHex(solid) ?? [0, 0, 0]
  const hueBg = "linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)"
  const satBg = `linear-gradient(to right, ${hsbToHex({ ...hsb, s: 0 })}, ${hsbToHex({ ...hsb, s: 100 })})`
  const briBg = `linear-gradient(to right, #000, ${hsbToHex({ ...hsb, b: 100 })})`
  const opBg = `linear-gradient(to right, rgba(${rgb.join(",")},0), rgb(${rgb.join(",")})), ${CHECKER}`
  const canPick = typeof window !== "undefined" && "EyeDropper" in window

  const pick = async () => {
    try {
      const r = await new (window as any).EyeDropper().open()
      const c = parseHex(r.sRGBHex)
      if (c) { const h = toHex(...c); setHsb(hexToHsb(h)); setHex(h); onChange(h, alpha) }
    } catch { /* cancelled */ }
  }
  const commitHex = () => {
    const c = parseHex(hex)
    if (c) { const h = toHex(...c); setHsb(hexToHsb(h)); setHex(h); onChange(h, alpha) } else setHex(none ? "" : color)
  }

  return (
    <div className="w-64 space-y-3 p-3">
      <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-neutral-300 text-xs font-medium">
        <button onClick={() => onChange(solid, alpha)} className={`flex items-center justify-center gap-1.5 py-1.5 ${!none ? "bg-violet-600 text-white" : "hover:bg-neutral-100"}`}>
          <span className="h-3.5 w-3.5 rounded-sm border border-white/60" style={{ background: solid }} /> Solid
        </button>
        <button onClick={() => onChange("none", alpha)} className={`flex items-center justify-center gap-1.5 border-l border-neutral-300 py-1.5 ${none ? "bg-violet-600 text-white" : "hover:bg-neutral-100"}`}>
          <span className="relative h-3.5 w-3.5 rounded-sm border border-neutral-400 bg-white"><span className="absolute inset-0" style={{ backgroundImage: "linear-gradient(135deg, transparent 44%, #e5484d 44%, #e5484d 56%, transparent 56%)" }} /></span> None
        </button>
      </div>
      <Slider label="Color" value={hsb.h / 3.6} bg={hueBg} onChange={v => apply({ h: v * 3.6 })} />
      <Slider label="Saturation" value={hsb.s} bg={satBg} onChange={v => apply({ s: v })} />
      <Slider label="Brightness" value={hsb.b} bg={briBg} onChange={v => apply({ b: v })} />
      <Slider label="Opacity" value={alpha * 100} bg={opBg} onChange={v => onChange(none ? "none" : solid, v / 100)} />
      <div className="flex items-center gap-2">
        <input
          value={hex} placeholder="#rrggbb" onChange={e => setHex(e.target.value)} onBlur={commitHex} onKeyDown={e => e.key === "Enter" && commitHex()}
          className="min-w-0 flex-1 rounded-md border border-neutral-300 px-2 py-1 font-mono text-xs"
        />
        {canPick && (
          <button onClick={pick} title="Pick a color from the screen" className="flex h-7 w-7 items-center justify-center rounded-md bg-neutral-100 text-neutral-700 hover:bg-neutral-200">
            <Icon name="eyedropper" className="h-4 w-4" />
          </button>
        )}
      </div>
      <div className="grid grid-cols-10 gap-1">
        {PALETTE.map(c => (
          <button
            key={c} title={c} onClick={() => { setHsb(hexToHsb(c)); setHex(c); onChange(c, alpha) }}
            className="aspect-square rounded border border-neutral-300 hover:scale-110" style={{ background: c }}
          />
        ))}
      </div>
    </div>
  )
}
