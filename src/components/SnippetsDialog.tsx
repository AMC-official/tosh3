import { useCallback, useEffect, useMemo, useState } from "react"
import { addSnippet, listSnippets, removeSnippet, type Snippet } from "../project/storage"
import { Icon } from "./Icons"
import ToshSnippet from "./ToshSnippet"

interface Props {
  /** Prefill for the "new snippet" form (the current sprite's code). */
  currentCode: string
  /** Called with the snippet's code when the user taps Insert. */
  onInsert(code: string): void
  onClose(): void
}

export default function SnippetsDialog({ currentCode, onInsert, onClose }: Props) {
  const [snippets, setSnippets] = useState<Snippet[]>([])
  const [query, setQuery] = useState("")
  const [name, setName] = useState("")
  const [code, setCode] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const refresh = useCallback(() => {
    listSnippets().then(s => { setSnippets(s); setError("") }).catch(() => { setSnippets([]); setError("Snippets are unavailable in this browser.") })
  }, [])
  useEffect(() => { refresh() }, [refresh])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return snippets
    return snippets.filter(s => s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q))
  }, [snippets, query])

  const save = async () => {
    if (!name.trim() || !code.trim()) return
    setBusy(true)
    try {
      await addSnippet(name.trim(), code)
      setName("")
      setCode("")
      refresh()
    } catch {
      setError("Could not save the snippet.")
    } finally {
      setBusy(false)
    }
  }

  const insert = (s: Snippet) => { onInsert(s.code); onClose() }

  return (
    <div
      role="dialog" aria-modal="true" aria-label="Snippets"
      onClick={onClose}
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/30 px-3 pt-3 sm:items-center"
      style={{ paddingBottom: "max(0.75rem, var(--safe-bottom))" }}
    >
      <div
        onClick={e => e.stopPropagation()}
        className="flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-surface shadow-xl"
      >
        <div className="flex items-center gap-2 border-b border-neutral-100 p-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-100 text-violet-700"><Icon name="code" className="h-4 w-4" /></span>
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">Snippets</span>
          <button onClick={onClose} aria-label="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100">
            <Icon name="close" className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-neutral-100 p-2">
          <label className="flex h-10 items-center gap-2 rounded-lg border border-neutral-200 px-2">
            <Icon name="search" className="h-4 w-4 shrink-0 text-neutral-400" />
            <input
              value={query} onChange={e => setQuery(e.target.value)} placeholder="Search snippets…"
              aria-label="Search snippets"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-neutral-400"
            />
            {query && <button onClick={() => setQuery("")} aria-label="Clear the search" className="rounded p-1 text-neutral-400 hover:text-neutral-700"><Icon name="close" className="h-3.5 w-3.5" /></button>}
          </label>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {error && <div className="mb-2 rounded-lg bg-red-50 px-2 py-1 text-xs text-red-700">{error}</div>}
          {shown.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-neutral-500">
              <Icon name="code" className="h-8 w-8 text-neutral-300" />
              {snippets.length === 0 ? "No snippets yet. Save one below to reuse it later." : `No snippet matches “${query}”.`}
            </div>
          ) : shown.map(s => (
            <div key={s.id} className="mb-2 rounded-lg border border-neutral-200 bg-neutral-50 p-2">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-neutral-800">{s.name}</span>
                <button onClick={() => insert(s)} className="flex h-8 shrink-0 items-center gap-1 rounded-lg bg-violet-600 px-2.5 text-xs font-medium text-white hover:bg-violet-700">
                  <Icon name="plus" className="h-3.5 w-3.5" /> Insert
                </button>
                <button onClick={() => { removeSnippet(s.id).then(refresh).catch(() => {}) }} title="Delete" aria-label={`Delete ${s.name}`} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-400 hover:text-red-600">
                  <Icon name="trash" className="h-4 w-4" />
                </button>
              </div>
              <pre className="mt-1.5 max-h-24 overflow-auto rounded bg-surface p-2 text-[11px] leading-snug">
                <ToshSnippet text={s.code} />
              </pre>
            </div>
          ))}
        </div>

        <div className="border-t border-neutral-100 p-2">
          <div className="flex items-center gap-2">
            <input
              value={name} onChange={e => setName(e.target.value)} placeholder="Snippet name"
              aria-label="Snippet name"
              className="h-9 min-w-0 flex-1 rounded-lg border border-neutral-200 px-2 text-sm outline-none"
            />
            <button
              onClick={() => setCode(currentCode)}
              title="Fill with the current sprite's code"
              className="flex h-9 shrink-0 items-center gap-1 rounded-lg bg-neutral-100 px-2 text-xs font-medium text-neutral-700 hover:bg-neutral-200"
            >
              <Icon name="code" className="h-3.5 w-3.5" /> Use current code
            </button>
          </div>
          <textarea
            value={code} onChange={e => setCode(e.target.value)}
            placeholder="Snippet code…"
            aria-label="Snippet code"
            rows={5}
            className="mt-2 w-full resize-y rounded-lg border border-neutral-200 p-2 font-mono text-xs outline-none"
          />
          <button
            onClick={save} disabled={busy || !name.trim() || !code.trim()}
            className="mt-2 flex h-9 w-full items-center justify-center gap-1 rounded-lg bg-violet-600 text-sm font-medium text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Icon name="plus" className="h-4 w-4" /> Save snippet
          </button>
        </div>
      </div>
    </div>
  )
}