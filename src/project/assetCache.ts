/**
 * Offline store for the Scratch asset library.
 *
 * The catalog and every asset file come from Scratch's CDN. When the user opts
 * in, responses are stored in IndexedDB so the library keeps working without a
 * connection. IndexedDB is used (not the Cache API) because it is not cleared
 * by normal browser cache cleanup. The choice is remembered in localStorage.
 */
import { openDb, STORE_ASSETS } from "./storage"

const KEY = "tosh3-assets-offline"

export function offlineAssetsEnabled(): boolean {
  try { return localStorage.getItem(KEY) === "1" } catch { return false }
}

export function offlineAssetsAsked(): boolean {
  try { return localStorage.getItem(KEY) !== null } catch { return false }
}

export function setOfflineAssets(on: boolean): void {
  try { localStorage.setItem(KEY, on ? "1" : "0") } catch { /* storage blocked */ }
}

interface CachedAsset {
  url: string
  status: number
  type: string
  body: Blob
  savedAt: number
}

function runTx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(db => new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE_ASSETS, mode)
    const req = fn(tx.objectStore(STORE_ASSETS))
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    tx.onabort = () => reject(tx.error)
  }))
}

async function getCached(url: string): Promise<CachedAsset | null> {
  const hit = await runTx<CachedAsset | undefined>("readonly", s => s.get(url))
  return hit ?? null
}

async function putCached(url: string, res: Response): Promise<void> {
  const body = await res.blob()
  const entry: CachedAsset = {
    url,
    status: res.status,
    type: res.headers.get("Content-Type") || "application/octet-stream",
    body,
    savedAt: Date.now(),
  }
  await runTx("readwrite", s => s.put(entry))
}

function toResponse(a: CachedAsset): Response {
  return new Response(a.body, { status: a.status, headers: { "Content-Type": a.type } })
}

/** Fetch a URL, always using and filling the store (for the small catalog files). */
export async function cachedFetchAlways(url: string): Promise<Response> {
  try {
    const hit = await getCached(url)
    if (hit) return toResponse(hit)
  } catch { /* IndexedDB unavailable */ }
  const res = await fetch(url)
  if (res.ok) {
    try { await putCached(url, res.clone()) } catch { /* quota or blocked */ }
  }
  return res
}

/** Fetch a URL, using and filling the offline store when the user opted in. */
export async function cachedFetch(url: string): Promise<Response> {
  if (!offlineAssetsEnabled()) return fetch(url)
  return cachedFetchAlways(url)
}

export interface AssetCacheStats {
  count: number
  bytes: number
}

/** Number of saved asset files and their total size. Catalog files are not counted. */
export async function assetCacheStats(): Promise<AssetCacheStats> {
  try {
    const all = await runTx<CachedAsset[]>("readonly", s => s.getAll())
    const list = (all ?? []).filter(a => a.url.includes("/internalapi/asset/"))
    return { count: list.length, bytes: list.reduce((n, a) => n + (a.body?.size ?? 0), 0) }
  } catch {
    return { count: 0, bytes: 0 }
  }
}

export interface DownloadResult {
  ok: number
  failed: number
}

/**
 * Download and store every URL. Existing entries are skipped, so the call can
 * be resumed after a failure. Runs a few requests at a time.
 */
export async function downloadAssets(
  urls: string[],
  onProgress?: (done: number, total: number) => void,
): Promise<DownloadResult> {
  const total = urls.length
  let done = 0
  let ok = 0
  let failed = 0
  let next = 0

  const worker = async () => {
    while (next < total) {
      const url = urls[next++]
      try {
        const hit = await getCached(url)
        if (hit) { ok++ } else {
          const res = await fetch(url)
          if (res.ok) { await putCached(url, res); ok++ } else { failed++ }
        }
      } catch {
        failed++
      }
      done++
      onProgress?.(done, total)
    }
  }

  const workers = Array.from({ length: Math.min(6, total) }, () => worker())
  await Promise.all(workers)
  return { ok, failed }
}
