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
  /** Copy a sprite and select the copy. */
  onDuplicate?(id: string): void
  /** Move a sprite one step forward (1) or back (-1) in the drawing order. */
  onLayer?(id: string, dir: 1 | -1): void
  /** Open the asset library filtered to sprites. */
  onOpenLibrary?(): void
}

// real thumbnails for the built-in sprites
const THUMB: Partial<Record<SpriteKind, string>> = Object.fromEntries(
  (["Cat", "Ball", "Turtle"] as SpriteKind[]).map(k => [k, makeSprite(k, k).costumes[0].dataUrl]),
)

const tool = "flex items-center gap-1 rounded-lg bg-neutral-100 px-2 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-200 disabled:cursor-not-allowed disabled:opacity-40"

export default function SpriteSelector({ targets, selected, onSelect, onAdd, onUpload, onDelete, onDropBackpack, onDuplicate, onLayer, onOpenLibrary }: Props) {
  const [open, setOpen] = useState(false)
  const [over, setOver] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const sel = targets.find(t => t.id === selected)

  // Dismiss by clicking the backdrop instead of mousedown-outside, so that
  // scrolling a parent container's scrollbar doesn't close the menu.
  // (No effect needed.)

  return (
    <div
      data-backpack-zone="sprites"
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
            <>
              <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
              {/* Desktop: dropdown */}
              <div className="absolute right-0 z-30 mt-1 hidden max-h-72 w-52 overflow-y-auto overflow-x-hidden rounded-lg border border-neutral-200 bg-surface py-1 shadow-lg lg:block">
              {SPRITE_KINDS.map(k => (
                <button key={k} onClick={() => { onAdd(k); setOpen(false) }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-violet-50">
                  {THUMB[k] ? <img src={THUMB[k]} alt="" className="h-6 w-6 object-contain" /> : <Icon name="palette" className="h-6 w-6 text-violet-600" />}{k === "Empty (paint)" ? "Paint a new sprite" : k}
                </button>
              ))}
              <button onClick={() => { file.current?.click(); setOpen(false) }} className="flex w-full items-center gap-2 border-t border-neutral-100 px-3 py-2 text-left text-sm hover:bg-violet-50">
                <Icon name="upload" className="h-6 w-6 p-0.5 text-violet-600" />Upload sprite / image…
              </button>
              {onOpenLibrary && (
                <button onClick={() => { onOpenLibrary(); setOpen(false) }} className="flex w-full items-center gap-2 border-t border-neutral-100 px-3 py-2 text-left text-sm hover:bg-violet-50">
                  <Icon name="library" className="h-6 w-6 p-0.5 text-violet-600" />From asset library…
                </button>
              )}
            </div>
            {/* Mobile: centered modal */}
            <div className="fixed inset-0 z-30 flex items-center justify-center p-4 lg:hidden" onClick={() => setOpen(false)}>
              <div className="w-full max-w-xs overflow-hidden rounded-2xl border border-neutral-200 bg-surface shadow-xl" onClick={e => e.stopPropagation()}>
                <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
                  <span className="text-sm font-semibold text-neutral-800">Add sprite</span>
                  <button onClick={() => setOpen(false)} className="rounded-full p-1 text-neutral-500 hover:bg-neutral-100" aria-label="Close"><Icon name="close" className="h-4 w-4" /></button>
                </div>
                <div className="max-h-[60vh] overflow-y-auto py-1">
                  {SPRITE_KINDS.map(k => (
                    <button key={k} onClick={() => { onAdd(k); setOpen(false) }} className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm hover:bg-violet-50">
                      {THUMB[k] ? <img src={THUMB[k]} alt="" className="h-6 w-6 object-contain" /> : <Icon name="palette" className="h-6 w-6 text-violet-600" />}{k === "Empty (paint)" ? "Paint a new sprite" : k}
                    </button>
                  ))}
                  <button onClick={() => { file.current?.click(); setOpen(false) }} className="flex w-full items-center gap-2 border-t border-neutral-100 px-4 py-2.5 text-left text-sm hover:bg-violet-50">
                    <Icon name="upload" className="h-6 w-6 p-0.5 text-violet-600" />Upload sprite / image…
                  </button>
                  {onOpenLibrary && (
                    <button onClick={() => { onOpenLibrary(); setOpen(false) }} className="flex w-full items-center gap-2 border-t border-neutral-100 px-4 py-2.5 text-left text-sm hover:bg-violet-50">
                      <Icon name="library" className="h-6 w-6 p-0.5 text-violet-600" />From asset library…
                    </button>
                  )}
                </div>
              </div>
            </div>
            </>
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
            <img src={t.costumes[0]?.dataUrl} alt="" className="checker h-14 w-14 rounded object-contain" />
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
      {/* The selected sprite's copy and drawing order, as full-size buttons: the
          corner of a thumbnail is too small to hit with a thumb. */}
      {sel && !sel.isStage && (
        <div className="flex flex-wrap gap-1.5 border-t border-neutral-100 px-2 py-1.5">
          <button onClick={() => onDuplicate?.(sel.id)} title={`Duplicate “${sel.name}”`} className={tool}>
            <Icon name="copy" className="h-3.5 w-3.5" /> Duplicate
          </button>
          <button onClick={() => onLayer?.(sel.id, 1)} title="Draw this sprite in front of the next one" className={tool}>
            <Icon name="front" className="h-3.5 w-3.5" /> Bring forward
          </button>
          <button onClick={() => onLayer?.(sel.id, -1)} title="Draw this sprite behind the previous one" className={tool}>
            <Icon name="back" className="h-3.5 w-3.5" /> Send back
          </button>
        </div>
      )}
    </div>
  )
}
