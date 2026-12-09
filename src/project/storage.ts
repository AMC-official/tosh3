import type { Project } from "./model"

const DB_NAME = "tosh3"
// 2 adds the backpack (a library reused across projects); older databases are upgraded in place.
// 3 adds the snippet library (reusable code fragments).
// 4 adds version history (named snapshots of a project).
// 5 adds the offline asset library (Scratch assets kept for offline use).
const DB_VERSION = 5
const STORE_AUTOSAVE = "autosave"
const STORE_RECENT = "recent"
export const STORE_BACKPACK = "backpack"
export const STORE_SNIPPETS = "snippets"
export const STORE_VERSIONS = "versions"
export const STORE_ASSETS = "assets"
const MAX_RECENT = 25

export interface RecentEntry {
  id: string
  name: string
  savedAt: number
  project: Project
}

export const MAX_VERSIONS = 20

let dbPromise: Promise<IDBDatabase> | null = null

export function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("IndexedDB unavailable"))
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_AUTOSAVE)) db.createObjectStore(STORE_AUTOSAVE, { keyPath: "key" })
      if (!db.objectStoreNames.contains(STORE_RECENT)) db.createObjectStore(STORE_RECENT, { keyPath: "id" })
      if (!db.objectStoreNames.contains(STORE_BACKPACK)) db.createObjectStore(STORE_BACKPACK, { keyPath: "id" })
      if (!db.objectStoreNames.contains(STORE_SNIPPETS)) db.createObjectStore(STORE_SNIPPETS, { keyPath: "id" })
      if (!db.objectStoreNames.contains(STORE_VERSIONS)) db.createObjectStore(STORE_VERSIONS, { keyPath: "id" })
      if (!db.objectStoreNames.contains(STORE_ASSETS)) db.createObjectStore(STORE_ASSETS, { keyPath: "url" })
    }
    req.onsuccess = () => {
      const db = req.result
      db.onversionchange = () => {
        db.close()
        dbPromise = null
      }
      resolve(db)
    }
    req.onerror = () => { dbPromise = null; reject(req.error) }
    req.onblocked = () => { dbPromise = null; reject(new Error("IndexedDB blocked")) }
  })
  return dbPromise
}

export type SaveResult = { ok: true } | { ok: false; quota: boolean; error: string }

export async function saveAutosave(project: Project): Promise<SaveResult> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_AUTOSAVE, "readwrite")
      const store = tx.objectStore(STORE_AUTOSAVE)
      store.put({ key: "current", project, savedAt: Date.now() })
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
    return { ok: true }
  } catch (e: any) {
    const quota = e?.name === "QuotaExceededError"
    return { ok: false, quota, error: String(e?.message ?? e) }
  }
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

// ---- snippets: reusable code fragments saved on this device
export interface Snippet {
  id: string
  name: string
  code: string
  savedAt: number
}

export async function listSnippets(): Promise<Snippet[]> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SNIPPETS, "readonly")
    const req = tx.objectStore(STORE_SNIPPETS).getAll()
    req.onsuccess = () => {
      const entries = (req.result as Snippet[]) ?? []
      entries.sort((a, b) => b.savedAt - a.savedAt)
      resolve(entries.map(e => ({ id: e.id, name: e.name, code: e.code, savedAt: e.savedAt })))
    }
    req.onerror = () => reject(req.error)
  })
}

export async function addSnippet(name: string, code: string): Promise<Snippet> {
  const entry: Snippet = { id: "s" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36), name: name || "Untitled snippet", code, savedAt: Date.now() }
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SNIPPETS, "readwrite")
    tx.objectStore(STORE_SNIPPETS).put(entry)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
  return entry
}

export async function removeSnippet(id: string): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SNIPPETS, "readwrite")
    tx.objectStore(STORE_SNIPPETS).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

// ---- versions: named snapshots of a project (version history)
export interface Version {
  id: string
  name: string
  savedAt: number
  projectName: string
  project: Project
}

export async function listVersions(): Promise<Version[]> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_VERSIONS, "readonly")
    const req = tx.objectStore(STORE_VERSIONS).getAll()
    req.onsuccess = () => {
      const entries = (req.result as Version[]) ?? []
      entries.sort((a, b) => b.savedAt - a.savedAt)
      resolve(entries.map(e => ({ id: e.id, name: e.name, savedAt: e.savedAt, projectName: e.projectName, project: e.project })))
    }
    req.onerror = () => reject(req.error)
  })
}

export async function addVersion(name: string, projectName: string, project: Project): Promise<Version> {
  const entry: Version = { id: "v" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36), name: name || "Untitled version", savedAt: Date.now(), projectName: projectName || "Untitled", project }
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_VERSIONS, "readwrite")
    const store = tx.objectStore(STORE_VERSIONS)
    store.put(entry)
    // cap versions: prune oldest beyond MAX_VERSIONS
    const getAllReq = store.getAll()
    getAllReq.onsuccess = () => {
      const all = (getAllReq.result as any[]) ?? []
      if (all.length > MAX_VERSIONS) {
        all.sort((a, b) => (a.savedAt ?? 0) - (b.savedAt ?? 0))
        const toDelete = all.slice(0, all.length - MAX_VERSIONS)
        for (const e of toDelete) store.delete(e.id)
      }
    }
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
  // surface quota errors: rethrow if QuotaExceededError
  return entry
}

export async function removeVersion(id: string): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_VERSIONS, "readwrite")
    tx.objectStore(STORE_VERSIONS).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

export async function loadVersion(id: string): Promise<Project | null> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_VERSIONS, "readonly")
    const req = tx.objectStore(STORE_VERSIONS).get(id)
    req.onsuccess = () => resolve((req.result?.project as Project) ?? null)
    req.onerror = () => reject(req.error)
  })
}
