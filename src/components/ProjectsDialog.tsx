import { useMemo, useState } from "react"
import type { Project } from "../project/model"
import type { RecentEntry } from "../project/storage"
import { Icon } from "./Icons"

interface Props {
  current: Project
  currentName: string
  recent: RecentEntry[]
  /** Open a saved project (it replaces the current one). */
  onOpen(project: Project, name: string): void
  /** Save the current project into this list. */
  onSave(): void
  onDuplicate(id: string): void
  onDelete(id: string): void
  onClose(): void
}

const row = "flex items-center gap-2 rounded-lg px-1.5 py-1.5 hover:bg-neutral-100"
const action = "flex h-9 shrink-0 items-center rounded-lg px-2 text-xs font-medium text-violet-700 hover:bg-violet-50"

/**
 * “My projects”: the local library of saved projects, instead of the old
 * Recent dropdown. It is a sheet on a phone and a dialog on a desktop, and its
 * rows carry a search, Open, Duplicate and Delete.
 */
export default function ProjectsDialog({ current, currentName, recent, onOpen, onSave, onDuplicate, onDelete, onClose }: Props) {
  const [query, setQuery] = useState("")
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? recent.filter(e => e.name.toLowerCase().includes(q)) : recent
  }, [recent, query])
  const thumb = (p: Project) => (p.targets.find(t => !t.isStage) ?? p.targets[0])?.costumes[0]?.dataUrl
  const sprites = (p: Project) => p.targets.length - 1
  const when = (at: number) => new Date(at).toLocaleString()

  return (
    <div
      role="dialog" aria-modal="true" aria-label="My projects"
      onClick={onClose}
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/30 px-3 pt-3 sm:items-center"
      style={{ paddingBottom: "max(0.75rem, var(--safe-bottom))" }}
    >
      <div
        onClick={e => e.stopPropagation()}
        className="flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-surface shadow-xl"
      >
        <div className="flex items-center gap-2 border-b border-neutral-100 p-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-100 text-violet-700"><Icon name="library" className="h-4 w-4" /></span>
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">My projects</span>
          <button
            onClick={onSave} title="Keep a copy of the current project here"
            className="flex h-9 shrink-0 items-center gap-1 rounded-lg bg-violet-600 px-2.5 text-xs font-medium text-white hover:bg-violet-700"
          ><Icon name="plus" className="h-3.5 w-3.5" /> Save “{currentName}”</button>
          <button onClick={onClose} aria-label="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100">
            <Icon name="close" className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-neutral-100 p-2">
          <label className="flex h-10 items-center gap-2 rounded-lg border border-neutral-200 px-2">
            <Icon name="search" className="h-4 w-4 shrink-0 text-neutral-400" />
            <input
              value={query} onChange={e => setQuery(e.target.value)} placeholder="Search saved projects…"
              aria-label="Search saved projects"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-neutral-400"
            />
            {query && <button onClick={() => setQuery("")} aria-label="Clear the search" className="rounded p-1 text-neutral-400 hover:text-neutral-700"><Icon name="close" className="h-3.5 w-3.5" /></button>}
          </label>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {/* the current project is already kept in the autosave, so it only needs a copy here */}
          <div className="mb-2 rounded-lg border border-dashed border-neutral-300 px-2 py-1.5 text-xs text-neutral-500">
            “{currentName}” is auto-saved on this device ({sprites(current)} sprite(s)); “Save” keeps a copy you can name.
          </div>
          {shown.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-neutral-500">
              <Icon name="library" className="h-8 w-8 text-neutral-300" />
              {recent.length === 0 ? "Nothing saved yet. Open a project, then “Save” to keep a copy here." : `No saved project matches “${query}”.`}
            </div>
          ) : shown.map(e => (
            <div key={e.id} className={row}>
              <img src={thumb(e.project)} alt="" className="checker h-10 w-10 shrink-0 rounded object-contain" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-neutral-800">{e.name}</span>
                <span className="block truncate text-[11px] text-neutral-500">{sprites(e.project)} sprite(s) · {when(e.savedAt)}</span>
              </span>
              <button onClick={() => onOpen(e.project, e.name)} className={action}>Open</button>
              <button onClick={() => onDuplicate(e.id)} title="Keep a copy under a new name" aria-label={`Duplicate ${e.name}`} className={`${action} w-9 justify-center`}>
                <Icon name="copy" className="h-4 w-4" />
              </button>
              <button onClick={() => onDelete(e.id)} title="Delete from this list" aria-label={`Delete ${e.name}`} className={`${action} w-9 justify-center !text-neutral-400 hover:!text-red-600`}>
                <Icon name="trash" className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
