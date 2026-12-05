import { useCallback, useEffect, useState, type DragEvent, type PointerEvent } from "react"
import {
  BACKPACK_DRAG, addToBackpack, beginBackpackDrag, clearBackpack, listBackpack, removeFromBackpack,
  endBackpackDrag, startBackpackFingerDrag,
  type BackpackItem, type BackpackPlace,
} from "../project/backpack"
import type { Target } from "../project/model"
import { Icon } from "./Icons"

interface Props {
  /** The sprite whose costumes, sounds and scripts “Add this sprite” saves. */
  target: Target
  onClose(): void
  /** Place an entry into the project (the same as dropping it on a list). */
  onPlace(item: BackpackItem, where: BackpackPlace): void
  onSaved(text: string): void
}

const KIND_LABEL = { sprite: "Sprite", costume: "Costume", sound: "Sound" }

/**
 * The backpack is a compact strip under the toolbar, not a modal dialog, so the
 * lists it feeds stay in view on a desktop. A phone cannot drag and drop (and
 * shows one pane at a time), so tapping an entry opens the places it can go; a
 * finger can also drag it onto a list that is on screen.
 */
export default function BackpackPanel({ target, onClose, onPlace, onSaved }: Props) {
  const [items, setItems] = useState<BackpackItem[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [menu, setMenu] = useState<BackpackItem | null>(null)

  const refresh = useCallback(() => {
    listBackpack().then(items => { setItems(items); setError("") }).catch(() => { setItems([]); setError("The backpack is unavailable in this browser.") })
  }, [])
  useEffect(() => { refresh() }, [refresh])

  const addSprite = async () => {
    setBusy(true)
    try {
      await addToBackpack({ kind: "sprite", name: target.name, target })
      onSaved(`Saved sprite “${target.name}” to the backpack.`)
      refresh()
    } catch {
      setError("Could not save the sprite to the backpack.")
    } finally {
      setBusy(false)
    }
  }
  const remove = (item: BackpackItem) => { removeFromBackpack(item.id).then(refresh).catch(() => {}) }
  const clear = () => {
    if (!window.confirm("Empty the backpack? Its saved sprites, costumes and sounds will be removed.")) return
    clearBackpack().then(refresh).catch(() => setError("Could not empty the backpack."))
  }
  const dragProps = (item: BackpackItem) => ({
    draggable: true,
    onDragStart: (e: DragEvent<HTMLDivElement>) => {
      e.dataTransfer.setData(BACKPACK_DRAG, item.id)
      e.dataTransfer.effectAllowed = "copy"
      beginBackpackDrag(item)
    },
    onDragEnd: endBackpackDrag,
    // A finger or pen drags the entry to a list that is on screen; still letting
    // the strip scroll sideways.
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === "mouse") return
      startBackpackFingerDrag(item, thumbnail(item) ?? "", e.clientX, e.clientY)
    },
  })
  const thumbnail = (item: BackpackItem) =>
    item.kind === "sprite" ? item.target?.costumes[0]?.dataUrl : item.costume?.dataUrl

  /** What this entry can become, most useful first, named after the selected sprite. */
  const places = (item: BackpackItem): { where: BackpackPlace; label: string }[] => {
    const into = `“${target.name}”`
    if (item.kind === "sprite") return [
      { where: "sprites", label: "Add as a new sprite" },
      { where: "costumes", label: `Add its costumes to ${into}` },
      { where: "sounds", label: `Add its sounds to ${into}` },
    ]
    if (item.kind === "costume") return [
      { where: "costumes", label: `Add to ${into}` },
      { where: "sprites", label: "Make a new sprite from it" },
    ]
    return [{ where: "sounds", label: `Add to ${into}` }]
  }

  return (
    <section aria-label="Backpack" className="shrink-0 border-b border-neutral-200 bg-surface">
      <div className="flex items-center gap-2 px-2 py-1.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-violet-100 text-violet-700"><Icon name="backpack" className="h-4 w-4" /></span>
        <span className="shrink-0 text-sm font-semibold">Backpack</span>
        <button
          onClick={addSprite} disabled={busy || target.isStage} title="Save this sprite and its scripts"
          className="flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-violet-600 px-2.5 text-xs font-medium text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-40"
        ><Icon name="plus" className="h-3.5 w-3.5" /> Add this {target.isStage ? "stage" : "sprite"}</button>
        <span className="hidden min-w-0 truncate text-xs text-neutral-500 lg:inline">
          Save a costume or a sound from its own tab, then tap an entry here to place it, or drag it onto a list.
        </span>
        {items.length > 0 && (
          <button onClick={clear} className="ml-auto h-8 shrink-0 rounded-lg px-2 text-xs font-medium text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800">Empty</button>
        )}
        <button
          onClick={onClose} title="Close the backpack" aria-label="Close the backpack"
          className={`${items.length ? "" : "ml-auto"} flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800`}
        ><Icon name="close" className="h-4 w-4" /></button>
      </div>

      {error && <div className="mx-2 mb-1.5 rounded-lg bg-red-50 px-2 py-1 text-xs text-red-700">{error}</div>}

      {items.length === 0 ? (
        <p className="px-2 pb-2 text-xs text-neutral-500">
          Nothing saved yet. “Add this sprite” keeps a copy here; costumes and sounds are saved from their tabs.
        </p>
      ) : (
        <div className="no-scrollbar flex gap-2 overflow-x-auto px-2 pb-2">
          {items.map(item => (
            <div
              key={item.id} {...dragProps(item)}
              title={`${KIND_LABEL[item.kind]} “${item.name}” — tap to place it, or drag it onto a list`}
              className="flex w-[96px] shrink-0 flex-col items-center rounded-lg border border-neutral-200 bg-neutral-50 p-1 hover:border-violet-300 hover:bg-violet-50"
              style={{ touchAction: "pan-x" }}
            >
              <button
                onClick={() => setMenu(item)} aria-haspopup="dialog"
                className="flex w-full cursor-pointer flex-col items-center rounded-md p-0.5 active:bg-violet-100"
              >
                <span className="flex h-11 w-full items-center justify-center">
                  {item.kind === "sound"
                    ? <Icon name="speaker" className="h-6 w-6 text-violet-500" />
                    : <img src={thumbnail(item)} alt="" className="checker h-11 w-11 rounded object-contain" />}
                </span>
                <span className="mt-0.5 w-full truncate text-center text-[11px] font-medium text-neutral-700">{item.name}</span>
                <span className="text-[9px] uppercase tracking-wide text-neutral-400">{KIND_LABEL[item.kind]}</span>
              </button>
              <span className="mt-1 flex w-full gap-1">
                <button
                  onClick={() => setMenu(item)} title="Place into the project"
                  className="h-10 flex-1 rounded-md bg-surface text-xs font-semibold text-violet-700 shadow-sm hover:bg-violet-600 hover:text-white"
                >Use</button>
                <button
                  onClick={() => remove(item)} title="Remove from the backpack" aria-label={`Remove ${item.name} from the backpack`}
                  className="flex h-10 w-10 items-center justify-center rounded-md bg-surface text-neutral-400 shadow-sm hover:text-red-600"
                ><Icon name="trash" className="h-4 w-4" /></button>
              </span>
            </div>
          ))}
        </div>
      )}

      {menu && (
        <div
          role="dialog" aria-modal="true" aria-label={`Use ${menu.name}`}
          onClick={() => setMenu(null)}
          // Above every pane, including the full-screen stage (z-50) and the
          // bottom bar (z-40), and clear of the home indicator.
          className="fixed inset-0 z-[60] flex items-end justify-center bg-black/30 px-3 pt-3"
          style={{ paddingBottom: "max(0.75rem, var(--safe-bottom))" }}
        >
          <div
            onClick={e => e.stopPropagation()}
            className="max-h-full w-full max-w-sm overflow-y-auto rounded-2xl border border-neutral-200 bg-surface shadow-xl"
          >
            <div className="flex items-center gap-2 border-b border-neutral-100 p-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-neutral-50">
                {menu.kind === "sound"
                  ? <Icon name="speaker" className="h-6 w-6 text-violet-500" />
                  : <img src={thumbnail(menu)} alt="" className="checker h-10 w-10 rounded object-contain" />}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{menu.name}</span>
              <span className="shrink-0 text-[10px] uppercase tracking-wide text-neutral-400">{KIND_LABEL[menu.kind]}</span>
            </div>
            <div className="flex flex-col gap-1 p-2">
              {places(menu).map(p => (
                <button
                  key={p.where}
                  onClick={() => { onPlace(menu, p.where); setMenu(null) }}
                  className="min-h-11 w-full rounded-lg bg-violet-600 px-3 py-2.5 text-left text-sm font-medium text-white hover:bg-violet-700"
                >{p.label}</button>
              ))}
              <button
                onClick={() => { remove(menu); setMenu(null) }}
                className="mt-1 min-h-11 w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium text-neutral-500 hover:bg-neutral-100"
              >Remove from the backpack</button>
            </div>
            <div className="border-t border-neutral-100 p-2">
              <button
                onClick={() => setMenu(null)}
                className="min-h-11 w-full rounded-lg px-3 py-2 text-sm font-medium text-neutral-600 hover:bg-neutral-100"
              >Cancel</button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
