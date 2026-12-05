import type { DragEvent } from "react"
import type { Costume, Sound, Target } from "./model"
import { openDb, STORE_BACKPACK } from "./storage"

/** What a library entry holds: a whole sprite, one costume, or one sound. */
export type BackpackKind = "sprite" | "costume" | "sound"

export interface BackpackItem {
  id: string
  kind: BackpackKind
  name: string
  savedAt: number
  /** the whole sprite (its costumes, sounds and scripts), for kind "sprite" */
  target?: Target
  costume?: Costume
  sound?: Sound
}

/** Where an entry can go: the sprite list, or the selected sprite's costumes or sounds. */
export type BackpackPlace = "sprites" | "costumes" | "sounds"

/** Older entries beyond this are dropped, so the library stays small. */
const MAX_ITEMS = 100

/** Drag payload: the dragged item is kept here, because a drop happens in this page. */
export const BACKPACK_DRAG = "application/x-tosh3-backpack"
let dragging: BackpackItem | null = null
export const beginBackpackDrag = (item: BackpackItem) => { dragging = item }
export const endBackpackDrag = () => { dragging = null }
/** The backpack item a drag carries, or null when something else is being dragged. */
export const droppedBackpackItem = (e: DragEvent): BackpackItem | null =>
  (dragging && e.dataTransfer.types.includes(BACKPACK_DRAG) ? dragging : null)

/**
 * The lists that accept an entry mark themselves with this attribute
 * (data-backpack-zone="sprites" | "costumes" | "sounds"); a finger drag looks
 * for it under the pointer, since phones have no HTML drag and drop.
 */
export const BACKPACK_ZONE_ATTR = "data-backpack-zone"

let zoneDrop: ((item: BackpackItem, zone: BackpackPlace) => void) | null = null
/** Register the app's handler for an entry released over a list (once, at start-up). */
export const setBackpackZoneDrop = (fn: (item: BackpackItem, zone: BackpackPlace) => void) => { zoneDrop = fn }

const zoneAt = (x: number, y: number): Element | null =>
  document.elementFromPoint(x, y)?.closest(`[${BACKPACK_ZONE_ATTR}]`) ?? null

/**
 * Drag an entry with a finger or a pen: a copy of its thumbnail follows the
 * pointer and is dropped on the list underneath it. A plain tap (released over
 * the strip itself) drops nothing, so the tap can open the place menu.
 */
export function startBackpackFingerDrag(item: BackpackItem, thumbnail: string, x: number, y: number): void {
  const ghost = document.createElement("div")
  ghost.setAttribute("aria-hidden", "true")
  ghost.style.cssText = "position:fixed;left:0;top:0;z-index:70;pointer-events:none;display:flex;align-items:center;justify-content:center;width:56px;height:56px;border-radius:12px;background:#fff;border:1px solid #ddd6fe;box-shadow:0 6px 18px rgba(0,0,0,.25);opacity:.9;transform:translate(-50%,-50%)"
  if (thumbnail) {
    const img = document.createElement("img")
    img.src = thumbnail
    img.alt = ""
    img.style.cssText = "max-width:44px;max-height:44px;object-fit:contain"
    ghost.appendChild(img)
  } else {
    ghost.textContent = item.name.slice(0, 4).toUpperCase() // a sound has no picture
    ghost.style.font = "600 11px system-ui, sans-serif"
    ghost.style.color = "#7c3aed"
  }
  document.body.appendChild(ghost)

  let zone: Element | null = null
  let moved = false
  const place = (cx: number, cy: number) => {
    ghost.style.left = `${cx}px`
    ghost.style.top = `${cy}px`
    const under = zoneAt(cx, cy)
    if (under === zone) return
    zone?.classList.remove("backpack-over")
    zone = under
    zone?.classList.add("backpack-over")
  }
  const done = () => {
    window.removeEventListener("pointermove", onMove)
    window.removeEventListener("pointerup", onUp)
    window.removeEventListener("pointercancel", onCancel)
    ghost.remove()
    zone?.classList.remove("backpack-over")
  }
  const onMove = (e: PointerEvent) => {
    if (!moved && Math.hypot(e.clientX - x, e.clientY - y) > 6) moved = true
    place(e.clientX, e.clientY)
  }
  const onUp = (e: PointerEvent) => {
    const target = zoneAt(e.clientX, e.clientY)
    const name = target?.getAttribute(BACKPACK_ZONE_ATTR) as BackpackPlace | null
    const hit = !!target && target === zone
    done()
    if (!moved || !hit || !name) return
    // The release also produces a click on that list (selecting a sprite or a
    // costume); swallow it so only the entry is placed.
    const swallow = (ev: MouseEvent) => { ev.stopPropagation(); ev.preventDefault() }
    window.addEventListener("click", swallow, { capture: true, once: true })
    setTimeout(() => window.removeEventListener("click", swallow, true), 400)
    zoneDrop?.(item, name)
  }
  const onCancel = () => done()

  window.addEventListener("pointermove", onMove)
  window.addEventListener("pointerup", onUp)
  window.addEventListener("pointercancel", onCancel)
  place(x, y)
}

export async function listBackpack(): Promise<BackpackItem[]> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BACKPACK, "readonly")
    const req = tx.objectStore(STORE_BACKPACK).getAll()
    req.onsuccess = () => resolve(((req.result as BackpackItem[]) ?? []).sort((a, b) => b.savedAt - a.savedAt))
    req.onerror = () => reject(req.error)
  })
}

export async function addToBackpack(entry: Omit<BackpackItem, "id" | "savedAt">): Promise<BackpackItem> {
  const item: BackpackItem = {
    ...entry,
    id: "b" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36),
    savedAt: Date.now(),
  }
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_BACKPACK, "readwrite")
    tx.objectStore(STORE_BACKPACK).put(item)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
  const all = await listBackpack()
  if (all.length > MAX_ITEMS) await removeFromBackpack(...all.slice(MAX_ITEMS).map(i => i.id))
  return item
}

export async function removeFromBackpack(...ids: string[]): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_BACKPACK, "readwrite")
    const store = tx.objectStore(STORE_BACKPACK)
    ids.forEach(id => store.delete(id))
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

export async function clearBackpack(): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_BACKPACK, "readwrite")
    tx.objectStore(STORE_BACKPACK).clear()
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}
