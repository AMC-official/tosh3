import { useEffect, useRef, useState, type DragEvent } from "react"
import type { Target } from "../project/model"
import { SPRITE_KINDS, makeSprite, type SpriteKind } from "../project/examples"
import { droppedBackpackItem, type BackpackItem } from "../project/backpack"
import { Icon } from "./Icons"

interface Props {
  targets: Target[]
  selected: string
  onSelect(id: string): void
  onAdd(kind: SpriteKind): void
  onUpload(file: File): void
  onDelete(id: string): void
  /** A backpack entry dropped on this list. */
  onDropBackpack?(item: BackpackItem): void
}

// real thumbnails for the built-in sprites
const THUMB: Partial<Record<SpriteKind, string>> = Object.fromEntries(
  (["Cat", "Ball", "Turtle"] as SpriteKind[]).map(k => [k, makeSprite(k, k).costumes[0].dataUrl]),
)

export default function SpriteSelector({ targets, selected, onSelect, onAdd, onUpload, onDelete, onDropBackpack }: Props) {
  const [open, setOpen] = useState(false)
  const [over, setOver] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const menu = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => !menu.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener("mousedown", h)
    return () => window.removeEventListener("mousedown", h)
  }, [open])

  return (
    <div
      onDragOver={(e: DragEvent) => { if (droppedBackpackItem(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; setOver(true) } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e: DragEvent) => { const it = droppedBackpackItem(e); if (!it) return; e.preventDefault(); setOver(false); onDropBackpack?.(it) }}
      className={`mt-2 rounded-lg border bg-surface shadow-sm ${over ? "border-violet-500 ring-2 ring-violet-300" : "border-neutral-200"}`}
    >
      <div className="flex items-center justify-between border-b border-neutral-100 px-3 py-2">
        <span className="text-sm font-semibold text-neutral-700">Sprites</span>
        <div className="relative" ref={menu}>
          <button onClick={() => setOpen(o => !o)} className="flex items-center gap-1 rounded-full bg-violet-600 px-3 py-1 text-sm font-medium text-white shadow hover:bg-violet-700">
            <Icon name="plus" className="h-4 w-4" /> Add sprite
          </button>
          {open && (
            <div className="absolute right-0 z-20 mt-1 w-52 overflow-hidden rounded-lg border border-neutral-200 bg-surface py-1 shadow-lg">
              {SPRITE_KINDS.map(k => (
                <button key={k} onClick={() => { onAdd(k); setOpen(false) }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-violet-50">
                  {THUMB[k] ? <img src={THUMB[k]} alt="" className="h-6 w-6 object-contain" /> : <Icon name="palette" className="h-6 w-6 text-violet-600" />}{k === "Empty (paint)" ? "Paint a new sprite" : k}
                </button>
              ))}
              <button onClick={() => { file.current?.click(); setOpen(false) }} className="flex w-full items-center gap-2 border-t border-neutral-100 px-3 py-2 text-left text-sm hover:bg-violet-50">
                <Icon name="upload" className="h-6 w-6 p-0.5 text-violet-600" />Upload sprite / image…
              </button>
            </div>
          )}
          <input
            ref={file} type="file" hidden accept=".sprite3,image/*"
            onChange={e => { const f = e.target.files?.[0]; if (f) onUpload(f); e.target.value = "" }}
          />
        </div>
      </div>
      <div className="flex max-h-48 flex-wrap gap-2 overflow-auto p-2">
        {targets.map(t => (
          <button
            key={t.id}
            onClick={() => onSelect(t.id)}
            className={`group relative flex w-[88px] flex-col items-center rounded-lg border-2 p-1.5 text-xs transition ${t.id === selected ? "border-violet-500 bg-violet-50" : "border-transparent bg-neutral-50 hover:bg-neutral-100"}`}
          >
            <img src={t.costumes[0]?.dataUrl} alt="" className="h-14 w-14 object-contain" />
            <span className="mt-1 w-full truncate text-center font-medium text-neutral-700">{t.name}</span>
            {!t.isStage && (
              <span
                role="button" title="Delete sprite"
                className="absolute right-1 top-1 hidden h-5 w-5 items-center justify-center rounded-full bg-surface text-neutral-500 shadow hover:text-red-600 group-hover:flex"
                onClick={e => { e.stopPropagation(); onDelete(t.id) }}
              ><Icon name="close" className="h-3 w-3" /></span>
            )}
          </button>
        ))}
      </div>
    </div>
  )
}
