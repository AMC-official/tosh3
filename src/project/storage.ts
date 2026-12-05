import type { Project } from "./model"

const DB_NAME = "tosh3"
// 2 adds the backpack (a library reused across projects); older databases are upgraded in place.
const DB_VERSION = 2
const STORE_AUTOSAVE = "autosave"
const STORE_RECENT = "recent"
export const STORE_BACKPACK = "backpack"
const MAX_RECENT = 25

export interface RecentEntry {
  id: string
  name: string
  savedAt: number
  project: Project
}

export function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("IndexedDB unavailable")); return }
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_AUTOSAVE)) db.createObjectStore(STORE_AUTOSAVE, { keyPath: "key" })
      if (!db.objectStoreNames.contains(STORE_RECENT)) db.createObjectStore(STORE_RECENT, { keyPath: "id" })
      if (!db.objectStoreNames.contains(STORE_BACKPACK)) db.createObjectStore(STORE_BACKPACK, { keyPath: "id" })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error("IndexedDB blocked"))
  })
}

export async function saveAutosave(project: Project): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_AUTOSAVE, "readwrite")
    const store = tx.objectStore(STORE_AUTOSAVE)
    store.put({ key: "current", project, savedAt: Date.now() })
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}

export async function loadAutosave(): Promise<Project | null> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_AUTOSAVE, "readonly")
    const req = tx.objectStore(STORE_AUTOSAVE).get("current")
    req.onsuccess = () => resolve((req.result?.project as Project) ?? null)
    req.onerror = () => reject(req.error)
  })
}

export async function clearAutosave(): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_AUTOSAVE, "readwrite")
    tx.objectStore(STORE_AUTOSAVE).delete("current")
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

export async function addRecent(name: string, project: Project): Promise<RecentEntry> {
  const entry: RecentEntry = { id: "r" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36), name: name || "Untitled", savedAt: Date.now(), project }
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_RECENT, "readwrite")
    const store = tx.objectStore(STORE_RECENT)
    store.put(entry)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  // prune oldest beyond MAX_RECENT
  const all = await listRecent()
  if (all.length > MAX_RECENT) {
    const toDelete = all.slice(MAX_RECENT)
    const db2 = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db2.transaction(STORE_RECENT, "readwrite")
      const store = tx.objectStore(STORE_RECENT)
      toDelete.forEach(e => store.delete(e.id))
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  }
  return entry
}

export async function listRecent(): Promise<RecentEntry[]> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_RECENT, "readonly")
    const req = tx.objectStore(STORE_RECENT).getAll()
    req.onsuccess = () => {
      const entries = (req.result as RecentEntry[]) ?? []
      entries.sort((a, b) => b.savedAt - a.savedAt)
      resolve(entries.map(e => ({ id: e.id, name: e.name, savedAt: e.savedAt, project: e.project })))
    }
    req.onerror = () => reject(req.error)
  })
}

export async function loadRecent(id: string): Promise<Project | null> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_RECENT, "readonly")
    const req = tx.objectStore(STORE_RECENT).get(id)
    req.onsuccess = () => resolve((req.result?.project as Project) ?? null)
    req.onerror = () => reject(req.error)
  })
}

export async function removeRecent(id: string): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_RECENT, "readwrite")
    tx.objectStore(STORE_RECENT).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}
