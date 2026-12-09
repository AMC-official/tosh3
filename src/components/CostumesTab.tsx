import { useRef, useState, type DragEvent } from "react"
import PaintEditor from "./PaintEditor"
import { Icon } from "./Icons"
import { droppedBackpackItem, type BackpackItem } from "../project/backpack"
import { costumeFromFile } from "../project/import"
import { svgDataUrl } from "../project/assets"
import { uniqueName, type Costume, type Target } from "../project/model"

interface Props {
  target: Target
  onCostumes(c: Costume[]): void
  /** Save this costume into the backpack. */
  onSaveToBackpack(c: Costume): void
  /** A backpack entry dropped on the costume list. */
  onDropBackpack?(item: BackpackItem): void
  /** Open the asset library filtered to costumes/backdrops. */
  onOpenLibrary?(): void
}

/** A new empty costume starts as vector (like Scratch); the editor can convert it to bitmap. */
const blank = (name: string): Costume => ({
  name, format: "svg", dataUrl: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2" viewBox="0 0 2 2"/>`), cx: 1, cy: 1, res: 1,
})

export default function CostumesTab({ target, onCostumes, onSaveToBackpack, onDropBackpack, onOpenLibrary }: Props) {
  const [sel, setSel] = useState(0)
  const [over, setOver] = useState(false)
  /** Phones/tablets show one section at a time: the costume list, or the editor for the selected costume. */
  const [view, setView] = useState<"manage" | "edit">("manage")
  const file = useRef<HTMLInputElement>(null)
  const list = target.costumes
  const idx = Math.min(sel, list.length - 1)
  const cur = list[idx]
  const names = list.map(c => c.name)
  const noun = target.isStage ? "backdrop" : "costume"

  const patch = (i: number, p: Partial<Costume>) => onCostumes(list.map((c, j) => (j === i ? { ...c, ...p } : c)))
  const addNew = () => {
    onCostumes([...list, blank(uniqueName(noun, names))]); setSel(list.length); setView("edit")
  }
  const duplicate = (i: number) => {
    onCostumes([...list.slice(0, i + 1), { ...list[i], name: uniqueName(list[i].name, names) }, ...list.slice(i + 1)]); setSel(i + 1)
  }
  const remove = (i: number) => {
    if (list.length <= 1) return
    onCostumes(list.filter((_, j) => j !== i)); setSel(Math.max(0, i - 1))
  }
  const shift = (i: number, d: number) => {
    const j = i + d
    if (j < 0 || j >= list.length) return
    const next = [...list]; [next[i], next[j]] = [next[j], next[i]]
    onCostumes(next); setSel(j)
  }
  const upload = async (f: File) => {
    try { onCostumes([...list, await costumeFromFile(f, names)]); setSel(list.length); setView("edit") } catch { /* unreadable image */ }
  }
  const pick = (i: number) => { setSel(i); setView("edit") }

  const seg = "flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition"

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 bg-neutral-100 p-2 sm:gap-3 sm:p-3 2xl:flex-row">
      {/* Phones: separate sections so the paint canvas gets the whole height */}
      <div role="tablist" aria-label="Costume sections" className="flex shrink-0 rounded-lg border border-neutral-200 bg-surface p-1 2xl:hidden">
        <button role="tab" aria-selected={view === "manage"} onClick={() => setView("manage")}
          className={`${seg} ${view === "manage" ? "bg-violet-600 text-white shadow" : "text-neutral-600 hover:bg-neutral-100"}`}>
          {target.isStage ? "Backdrops" : "Costumes"}
        </button>
        <button role="tab" aria-selected={view === "edit"} onClick={() => setView("edit")}
          className={`${seg} ${view === "edit" ? "bg-violet-600 text-white shadow" : "text-neutral-600 hover:bg-neutral-100"}`}>
          Edit {noun}
        </button>
      </div>

      {/* Section 1: manage and select costumes */}
      <div
        data-backpack-zone="costumes"
        onDragOver={(e: DragEvent) => { if (droppedBackpackItem(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; setOver(true) } }}
        onDragLeave={() => setOver(false)}
        onDrop={(e: DragEvent) => { const it = droppedBackpackItem(e); if (!it) return; e.preventDefault(); setOver(false); onDropBackpack?.(it) }}
        className={`${view === "edit" ? "hidden 2xl:flex" : "flex"} min-h-0 flex-1 flex-col overflow-hidden rounded-xl border bg-surface shadow-sm 2xl:w-44 2xl:flex-none ${over ? "border-violet-500 ring-2 ring-violet-300" : "border-neutral-200"}`}
      >
        <div className="grid min-h-0 flex-1 grid-cols-2 content-start gap-2 overflow-y-auto p-2 sm:grid-cols-3 2xl:flex 2xl:flex-col">
          {list.map((c, i) => (
            <div
              key={i} onClick={() => pick(i)}
              className={`group relative cursor-pointer rounded-lg border-2 p-1.5 2xl:w-auto ${i === idx ? "border-violet-500 bg-violet-50" : "border-transparent bg-neutral-50 hover:bg-neutral-100"}`}
            >
              <span className="absolute left-1.5 top-1 text-[10px] font-bold text-neutral-400">{i + 1}</span>
              <img src={c.dataUrl} alt="" className="checker mx-auto h-16 w-16 rounded object-contain sm:h-20 sm:w-20 2xl:h-16 2xl:w-16" />
              <input
                value={c.name} onClick={e => e.stopPropagation()} onChange={e => patch(i, { name: e.target.value })}
                className="mt-1 w-full rounded bg-transparent px-1 text-center text-xs font-medium text-neutral-700 outline-none focus:bg-surface focus:ring-1 focus:ring-violet-300"
              />
              <div className={`mt-1 flex justify-center gap-0.5 transition-opacity ${i === idx ? "" : "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100"}`}>
                <button title="Move up" aria-label={`Move ${c.name} up`} className={`rounded bg-surface px-1 text-xs shadow hover:text-violet-600 ${i === 0 ? "invisible" : ""}`} onClick={e => { e.stopPropagation(); shift(i, -1) }}><Icon name="up" className="h-3.5 w-3.5" /></button>
                <button title="Move down" aria-label={`Move ${c.name} down`} className={`rounded bg-surface px-1 text-xs shadow hover:text-violet-600 ${i === list.length - 1 ? "invisible" : ""}`} onClick={e => { e.stopPropagation(); shift(i, 1) }}><Icon name="down" className="h-3.5 w-3.5" /></button>
                <button title="Save to the backpack" aria-label={`Save ${c.name} to the backpack`} className="rounded bg-surface px-1 text-xs shadow hover:text-violet-600" onClick={e => { e.stopPropagation(); onSaveToBackpack(c) }}><Icon name="backpack" className="h-3.5 w-3.5" /></button>
                <button title="Duplicate" aria-label={`Duplicate ${c.name}`} className="rounded bg-surface px-1 text-xs shadow hover:text-violet-600" onClick={e => { e.stopPropagation(); duplicate(i) }}><Icon name="copy" className="h-3.5 w-3.5" /></button>
                {list.length > 1 && <button title="Delete" aria-label={`Delete ${c.name}`} className="rounded bg-surface px-1 text-xs shadow hover:text-red-600" onClick={e => { e.stopPropagation(); remove(i) }}><Icon name="close" className="h-3.5 w-3.5" /></button>}
              </div>
            </div>
          ))}
        </div>
        <div className="flex gap-1.5 overflow-x-auto border-t border-neutral-200 p-2 no-scrollbar 2xl:flex-col 2xl:gap-1.5 2xl:overflow-visible">
          <button onClick={addNew} className="flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-violet-600 px-2 py-1.5 text-xs font-medium text-white hover:bg-violet-700 2xl:w-full 2xl:text-sm"><Icon name="palette" className="h-4 w-4 shrink-0" /> Paint new {noun}</button>
          <button onClick={() => file.current?.click()} className="flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-neutral-100 px-2 py-1.5 text-xs hover:bg-neutral-200 2xl:w-full 2xl:text-sm"><Icon name="upload" className="h-4 w-4 shrink-0" /> Upload image</button>
          {onOpenLibrary && <button onClick={onOpenLibrary} className="flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-neutral-100 px-2 py-1.5 text-xs hover:bg-neutral-200 2xl:w-full 2xl:text-sm"><Icon name="library" className="h-4 w-4 shrink-0" /> From library</button>}
          <input ref={file} type="file" accept="image/*" hidden onChange={e => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = "" }} />
        </div>
      </div>

      {/* Section 2: edit the selected costume (full height on phones) */}
      <div className={`${view === "edit" ? "flex" : "hidden 2xl:flex"} min-h-0 min-w-0 flex-1 flex-col`}>
        {cur && <PaintEditor key={`${target.id}:${idx}:${cur.format}`} costume={cur} onSave={c => patch(idx, c)} onRename={name => patch(idx, { name })} />}
      </div>
    </div>
  )
}
