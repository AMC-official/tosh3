import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { Project } from "../project/model"
import { addVersion, listVersions, removeVersion, type Version } from "../project/storage"
import { projectToText, diffLines, hunks, diffStats } from "../project/diff"
import { Icon } from "./Icons"
import ToshSnippet from "./ToshSnippet"

interface Props {
  current: Project
  currentName: string
  onRestore(project: Project, name: string): void
  onClose(): void
}

const when = (at: number) => new Date(at).toLocaleString()

export default function VersionsDialog({ current, currentName, onRestore, onClose }: Props) {
  const [versions, setVersions] = useState<Version[]>([])
  const [query, setQuery] = useState("")
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [selected, setSelected] = useState<string | null>(null)
  const [compareA, setCompareA] = useState<string>("current")
  const [compareB, setCompareB] = useState<string>("")
  const [showDiff, setShowDiff] = useState(false)
  const [diffData, setDiffData] = useState<{ lines: any[]; stats: { added: number; removed: number } } | null>(null)
  const [computing, setComputing] = useState(false)

  const refresh = useCallback(() => {
    listVersions().then(v => { setVersions(v); setError("") }).catch(() => { setVersions([]); setError("Version history is unavailable in this browser.") })
  }, [])
  useEffect(() => { refresh() }, [refresh])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return versions
    return versions.filter(v => v.name.toLowerCase().includes(q) || v.projectName.toLowerCase().includes(q))
  }, [versions, query])

  const save = async () => {
    if (busy) return
    setBusy(true)
    try {
      await addVersion(name.trim() || `Version ${versions.length + 1}`, currentName, current)
      setName("")
      refresh()
    } catch {
      setError("Could not save this version.")
    } finally {
      setBusy(false)
    }
  }

  const restore = (v: Version) => {
    if (!window.confirm(`Restore “${v.name}”? This replaces the current project.`)) return
    onRestore(v.project, v.name)
    onClose()
  }

  const remove = (id: string) => {
    removeVersion(id).then(refresh).catch(() => {})
  }

  const diffLinesRender = useMemo(() => (diffData ? hunks(diffData.lines, 2) : []), [diffData])

  // Build the diff via the compiler worker (off the main thread).
  useEffect(() => {
    if (!showDiff) { setDiffData(null); return }
    const resolveProject = (key: string): Project | null => {
      if (key === "current") return current
      const v = versions.find(x => x.id === key)
      return v ? v.project : null
    }
    const oldProject = resolveProject(compareA)
    const bKey = compareB || (versions[0]?.id ?? "current")
    const newProject = resolveProject(bKey)
    setComputing(true)
    const w = new Worker(new URL("../compiler/compiler.worker.ts", import.meta.url), { type: "module" })
    const id = Date.now()
    w.onmessage = (e: MessageEvent) => {
      if (e.data?.type === "diffResult" && e.data.id === id) {
        const lines = e.data.lines ?? []
        setDiffData({ lines, stats: diffStats(lines) })
        setComputing(false)
        w.terminate()
      }
    }
    w.postMessage({ type: "diff", id, oldProject, newProject })
    return () => { w.terminate(); setComputing(false) }
  }, [showDiff, compareA, compareB, versions, current])

  return (
    <div
      role="dialog" aria-modal="true" aria-label="Version history"
      onClick={onClose}
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/30 px-3 pt-3 sm:items-center"
      style={{ paddingBottom: "max(0.75rem, var(--safe-bottom))" }}
    >
      <div
        onClick={e => e.stopPropagation()}
        className="flex max-h-full w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-surface shadow-xl"
      >
        <div className="flex items-center gap-2 border-b border-neutral-100 p-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-100 text-violet-700"><Icon name="history" className="h-4 w-4" /></span>
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">Version history</span>
          <button onClick={onClose} aria-label="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100">
            <Icon name="close" className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-neutral-100 p-2">
          <label className="flex h-10 items-center gap-2 rounded-lg border border-neutral-200 px-2">
            <Icon name="search" className="h-4 w-4 shrink-0 text-neutral-400" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search versions…" aria-label="Search versions"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-neutral-400" />
            {query && <button onClick={() => setQuery("")} aria-label="Clear the search" className="rounded p-1 text-neutral-400 hover:text-neutral-700"><Icon name="close" className="h-3.5 w-3.5" /></button>}
          </label>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {error && <div className="mb-2 rounded-lg bg-red-50 px-2 py-1 text-xs text-red-700">{error}</div>}
          {shown.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-neutral-500">
              <Icon name="history" className="h-8 w-8 text-neutral-300" />
              {versions.length === 0 ? "No saved versions yet. Save one below to keep a snapshot." : `No version matches “${query}”.`}
            </div>
          ) : shown.map(v => (
            <div key={v.id} className="mb-2 rounded-lg border border-neutral-200 bg-neutral-50 p-2">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-neutral-800">{v.name}</span>
                  <span className="block truncate text-[11px] text-neutral-500">{v.projectName} · {when(v.savedAt)}</span>
                </span>
                <button onClick={() => restore(v)} className="flex h-8 shrink-0 items-center gap-1 rounded-lg bg-violet-600 px-2.5 text-xs font-medium text-white hover:bg-violet-700">
                  <Icon name="undo" className="h-3.5 w-3.5" /> Restore
                </button>
                <button onClick={() => { if (compareB === v.id) setCompareB(""); setCompareA(v.id) }} title="Use as the left side of a diff" aria-label={`Compare from ${v.name}`} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-400 hover:text-violet-700">
                  <Icon name="code" className="h-4 w-4" />
                </button>
                <button onClick={() => remove(v.id)} title="Delete" aria-label={`Delete ${v.name}`} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-400 hover:text-red-600">
                  <Icon name="trash" className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Compare section */}
        <div className="border-t border-neutral-100 p-2">
          <div className="flex items-center gap-2 mb-2">
            <span className="text-xs font-semibold text-neutral-600">Compare</span>
            <button
              onClick={() => setShowDiff(s => !s)}
              className="ml-auto flex h-8 items-center gap-1 rounded-lg bg-neutral-100 px-2.5 text-xs font-medium text-neutral-700 hover:bg-neutral-200"
            >{showDiff ? "Hide diff" : "Show diff"}</button>
          </div>
          {showDiff && (
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
              <select value={compareA} onChange={e => setCompareA(e.target.value)} aria-label="Left version" className="h-8 min-w-0 flex-1 rounded-lg border border-neutral-200 bg-surface px-2">
                <option value="current">Current</option>
                {versions.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
              <span className="text-neutral-400">→</span>
              <select value={compareB} onChange={e => setCompareB(e.target.value)} aria-label="Right version" className="h-8 min-w-0 flex-1 rounded-lg border border-neutral-200 bg-surface px-2">
                <option value="">(pick one)</option>
                <option value="current">Current</option>
                {versions.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </div>
          )}
          {showDiff && computing && (
            <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-2 text-xs text-neutral-500">Computing diff…</div>
          )}
          {showDiff && !computing && diffData && (
            <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-2">
              <div className="mb-1 text-[11px] text-neutral-500">
                +{diffData.stats.added} / −{diffData.stats.removed} lines
              </div>
              <pre className="max-h-64 overflow-auto rounded bg-surface p-2 text-[11px] leading-snug">
                {diffLinesRender.map((l, i) => {
                  if (l.skip && l.skip > 0) {
                    return <div key={i} className="text-neutral-400 italic">… {l.skip} unchanged line(s) …</div>
                  }
                  const cls = l.kind === "add" ? "bg-green-100 text-green-800" : l.kind === "del" ? "bg-red-100 text-red-800" : "text-neutral-700"
                  const prefix = l.kind === "add" ? "+" : l.kind === "del" ? "−" : " "
                  return (
                    <div key={i} className={`whitespace-pre-wrap ${cls}`}>
                      <span className="select-none opacity-60">{prefix} </span>
                      {l.kind === "equal" ? <ToshSnippet text={l.text} /> : l.text}
                    </div>
                  )
                })}
              </pre>
            </div>
          )}
        </div>

        <div className="border-t border-neutral-100 p-2">
          <div className="flex items-center gap-2">
            <input
              value={name} onChange={e => setName(e.target.value)} placeholder="Version name"
              aria-label="Version name"
              className="h-9 min-w-0 flex-1 rounded-lg border border-neutral-200 px-2 text-sm outline-none"
            />
            <button
              onClick={save} disabled={busy}
              className="flex h-9 shrink-0 items-center gap-1 rounded-lg bg-violet-600 px-3 text-sm font-medium text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Icon name="plus" className="h-4 w-4" /> Save version
            </button>
          </div>
          <div className="mt-1 text-[11px] text-neutral-500">
            Snapshots the whole project (code, costumes, sounds, variables) on this device.
          </div>
        </div>
      </div>
    </div>
  )
}
