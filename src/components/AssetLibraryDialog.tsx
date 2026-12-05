import { useEffect, useMemo, useState } from "react"
import { Icon } from "./Icons"
import { ASSET_LIBRARY, ASSET_CATEGORIES, kindCategory, type AssetEntry, type AssetCategory } from "../project/assetLibrary"

interface Props {
  /** Filter to a single kind; omit to show everything. */
  kindFilter?: AssetEntry["kind"]
  onAdd: (entry: AssetEntry) => void
  onClose: () => void
}

export default function AssetLibraryDialog({ kindFilter, onAdd, onClose }: Props) {
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState<AssetCategory>("All")

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", k)
    return () => window.removeEventListener("keydown", k)
  }, [onClose])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return ASSET_LIBRARY.filter(e => {
      if (kindFilter && e.kind !== kindFilter) return false
      if (category !== "All" && kindCategory(e.kind) !== category) return false
      if (q && !e.name.toLowerCase().includes(q) && !e.category.toLowerCase().includes(q)) return false
      return true
    })
  }, [query, category, kindFilter])

  const categories = kindFilter
    ? (["All", kindCategory(kindFilter)] as AssetCategory[])
    : ASSET_CATEGORIES

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3" onClick={onClose}>
      <div
        className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-surface shadow-xl"
        onClick={e => e.stopPropagation()}
        role="dialog" aria-modal="true" aria-label="Asset library"
      >
        <div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3">
          <h2 className="text-base font-semibold">Asset library</h2>
          <button onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800">
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b border-neutral-200 px-4 py-2">
          <input
            autoFocus value={query} onChange={e => setQuery(e.target.value)}
            placeholder="Search assets…"
            className="min-w-0 flex-1 rounded-lg border border-neutral-300 px-3 py-1.5 text-sm outline-none focus:border-violet-400 focus:ring-1 focus:ring-violet-300"
          />
          <div className="flex flex-wrap gap-1">
            {categories.map(c => (
              <button
                key={c} onClick={() => setCategory(c)}
                className={`rounded-full px-3 py-1 text-xs font-medium ${category === c ? "bg-violet-600 text-white" : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"}`}
              >{c}</button>
            ))}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-4">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-sm text-neutral-500">No assets match.</div>
          ) : (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5">
              {filtered.map(e => (
                <button
                  key={e.id}
                  onClick={() => { onAdd(e); onClose() }}
                  className="group flex flex-col items-center gap-1 rounded-xl border border-neutral-200 bg-neutral-50 p-2 text-center transition hover:border-violet-400 hover:bg-violet-50"
                  title={`Add ${e.name}`}
                >
                  <div className="flex h-16 w-full items-center justify-center overflow-hidden rounded-lg bg-white">
                    {e.thumb ? (
                      <img src={e.thumb} alt="" className="checker h-14 w-14 object-contain" />
                    ) : (
                      <Icon name="speaker" className="h-8 w-8 text-neutral-400" />
                    )}
                  </div>
                  <span className="w-full truncate text-xs font-medium text-neutral-700">{e.name}</span>
                  <span className="text-[10px] text-neutral-400">{e.category}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
