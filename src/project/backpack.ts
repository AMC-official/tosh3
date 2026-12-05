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
