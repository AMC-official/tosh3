import { useEffect, useRef, useState, type ReactNode } from "react"
import { Icon, type IconName } from "./Icons"
import ColorPicker from "./ColorPicker"

/** Toolbar button with a small caption underneath, like Scratch's paint editor. */
export function TB({ icon, label, onClick, disabled, active, title }: { icon: IconName; label: string; onClick?(): void; disabled?: boolean; active?: boolean; title?: string }) {
  return (
    <button
      onClick={onClick} disabled={disabled} title={title ?? label}
      className={`flex min-w-[52px] shrink-0 flex-col items-center gap-0.5 rounded-md px-1.5 py-1 text-[10px] leading-tight transition disabled:cursor-default disabled:opacity-35 ${active ? "bg-violet-600 text-white" : "text-neutral-700 hover:bg-neutral-200 disabled:hover:bg-transparent"}`}
    >
      <Icon name={icon} className="h-[18px] w-[18px]" />
      <span>{label}</span>
    </button>
  )
}

/** A bordered cluster of toolbar buttons. */
export const Cluster = ({ children }: { children: ReactNode }) => (
  <div className="flex shrink-0 items-center rounded-lg border border-neutral-200 bg-surface p-0.5">{children}</div>
)

/** Tool palette: a two-column column on the left of the canvas, a scrollable row above it on phones. */
export function ToolGrid({ tools, tool, setTool }: { tools: { id: string; icon: IconName; label: string }[]; tool: string; setTool(id: string): void }) {
  return (
    <div className="flex w-full shrink-0 gap-1.5 overflow-x-auto border-b border-neutral-200 bg-neutral-50 p-2 lg:grid lg:h-fit lg:w-[92px] lg:grid-cols-2 lg:overflow-visible lg:border-b-0 lg:border-r">
      {tools.map(t => (
        <button
          key={t.id} title={t.label} onClick={() => setTool(t.id)}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${tool === t.id ? "bg-violet-600 text-white shadow" : "text-neutral-700 hover:bg-neutral-200"}`}
        ><Icon name={t.icon} className="h-5 w-5" /></button>
      ))}
    </div>
  )
}

/** A colour swatch that opens the HSB + opacity picker. */
export function ColorField({ label, color, alpha, onChange }: { label: string; color: string; alpha: number; onChange(color: string, alpha: number): void }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="relative shrink-0">
      <div className="flex items-center gap-2">
        <span className="text-xs font-semibold text-neutral-600">{label}</span>
        <button
          onClick={() => setOpen(true)} title={`${label} color`}
          className="flex h-8 w-14 items-center justify-between gap-1 rounded-md border border-neutral-300 bg-surface px-1.5 hover:border-violet-400"
        >
          <span
            className="h-5 w-6 rounded-sm border border-neutral-300"
            style={color === "none"
              ? { backgroundImage: "linear-gradient(135deg, #fff 44%, #e5484d 44%, #e5484d 56%, #fff 56%)" }
              : { background: `linear-gradient(${color}, ${color}), repeating-conic-gradient(#cbd5e1 0% 25%, #fff 0% 50%) 0 0 / 6px 6px`, opacity: 1, backgroundBlendMode: "normal" }}
          >
            {color !== "none" && alpha < 1 && <span className="block h-full w-full rounded-sm" style={{ background: `repeating-conic-gradient(#cbd5e1 0% 25%, #fff 0% 50%) 0 0 / 6px 6px`, opacity: 1 - alpha, mixBlendMode: "normal" }} />}
          </span>
          <Icon name="down" className="h-3 w-3 text-neutral-500" />
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3" onClick={() => setOpen(false)}>
          <div className="max-h-[90vh] overflow-auto rounded-2xl border border-neutral-200 bg-surface shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-2">
              <span className="text-sm font-semibold text-neutral-800">{label} color</span>
              <button onClick={() => setOpen(false)} className="rounded-full p-1 text-neutral-500 hover:bg-neutral-100" aria-label="Close"><Icon name="close" className="h-4 w-4" /></button>
            </div>
            <ColorPicker color={color} alpha={alpha} onChange={onChange} />
          </div>
        </div>
      )}
    </div>
  )
}

export function SizeField({ value, onChange, label = "Size" }: { value: number; onChange(v: number): void; label?: string }) {
  return (
    <label className="flex shrink-0 items-center gap-2 text-xs font-semibold text-neutral-600">
      {label}
      <input
        type="number" min={1} max={200} value={value}
        onChange={e => { const v = parseInt(e.target.value, 10); if (v > 0) onChange(Math.min(200, v)) }}
        className="h-8 w-14 rounded-md border border-neutral-300 px-2 text-center text-sm font-normal"
      />
    </label>
  )
}

/** Costume name field shown at the left of the top row. */
export function NameField({ value, onChange }: { value: string; onChange(v: string): void }) {
  return (
    <label className="flex shrink-0 items-center gap-2 text-xs font-semibold text-neutral-600">
      Costume
      <input value={value} onChange={e => onChange(e.target.value)} className="h-8 w-28 rounded-md border border-neutral-300 px-2 text-sm font-normal sm:w-36" />
    </label>
  )
}
