import { useRef, useState, useEffect } from "react"
import { createPortal } from "react-dom"
import { EXAMPLES } from "../project/examples"
import type { RecentEntry } from "../project/storage"
import HelpDialog from "./HelpDialog"
import { Icon } from "./Icons"

interface Props {
  dark: boolean
  onToggleDark(): void
  onOpen(file: File): void
  onDownload(): void
  onExample(name: string): void
  projectName: string
  recent: RecentEntry[]
  onOpenRecent(id: string): void
  onDeleteRecent(id: string): void
  canUndo: boolean
  canRedo: boolean
  onUndo(): void
  onRedo(): void
  onBackpack(): void
}

const btn = "flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-neutral-100 px-2.5 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-200 sm:px-3"

export default function Toolbar({ dark, onToggleDark, onOpen, onDownload, onExample, projectName, recent, onOpenRecent, onDeleteRecent, canUndo, canRedo, onUndo, onRedo, onBackpack }: Props) {
  const file = useRef<HTMLInputElement>(null)
  const [help, setHelp] = useState(false)
  const [recentOpen, setRecentOpen] = useState(false)
  const [menuAt, setMenuAt] = useState({ top: 0, left: 0 })
  const recentBtn = useRef<HTMLButtonElement>(null)
  const recentRef = useRef<HTMLDivElement>(null)

  // The toolbar row scrolls sideways, so the menu is drawn over the page and
  // anchored under its button; anchored inside the row, it would be clipped.
  const openRecent = () => {
    const r = recentBtn.current?.getBoundingClientRect()
    if (r) setMenuAt({ top: r.bottom + 4, left: Math.max(8, Math.min(r.left, window.innerWidth - 264)) })
    setRecentOpen(true)
  }
  useEffect(() => {
    if (!recentOpen) return
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node
      if (!recentRef.current?.contains(t) && !recentBtn.current?.contains(t)) setRecentOpen(false)
    }
    const close = () => setRecentOpen(false)
    document.addEventListener("mousedown", onDoc)
    window.addEventListener("resize", close)
    window.addEventListener("scroll", close, true)
    return () => {
      document.removeEventListener("mousedown", onDoc)
      window.removeEventListener("resize", close)
      window.removeEventListener("scroll", close, true)
    }
  }, [recentOpen])

  return (
    <>
      {/* One compact row: on a phone it scrolls sideways instead of wrapping into a half-empty second row. */}
      <div className="no-scrollbar flex flex-nowrap items-center gap-2 overflow-x-auto border-b border-neutral-200 bg-surface px-2 py-2 sm:gap-3 sm:px-3">
        <div className="flex shrink-0 items-center gap-2">
          {/* The same logo the website shows: “tosh” with an accented “3”. */}
          <span aria-label="tosh3" className="text-lg font-extrabold tracking-tight sm:text-xl">
            tosh<span className="text-violet-600 dark:text-violet-400">3</span>
          </span>
          <span className="hidden text-sm text-neutral-400 sm:inline">· {projectName}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            onClick={onUndo} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo"
            className={`${btn} disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-neutral-100`}
          ><Icon name="undo" className="h-4 w-4" /> <span className="hidden sm:inline">Undo</span></button>
          <button
            onClick={onRedo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo"
            className={`${btn} disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-neutral-100`}
          ><Icon name="redo" className="h-4 w-4" /> <span className="hidden sm:inline">Redo</span></button>
        </div>
        <button onClick={() => file.current?.click()} title="Open a Scratch project" aria-label="Open a Scratch project" className={btn}>
          <Icon name="folder" className="h-4 w-4" /> <span className="hidden sm:inline">Open</span>
        </button>
        <input ref={file} type="file" hidden accept=".sb3,.sb2,.sb" onChange={e => { const f = e.target.files?.[0]; if (f) onOpen(f); e.target.value = "" }} />
        <button onClick={onDownload} title="Save the project as .sb3" aria-label="Save the project as .sb3" className={btn}>
          <Icon name="download" className="h-4 w-4" /> <span className="hidden sm:inline">Save .sb3</span>
        </button>
        <button
          ref={recentBtn} onClick={() => (recentOpen ? setRecentOpen(false) : openRecent())}
          title="Recent projects" aria-label="Recent projects" aria-expanded={recentOpen} className={btn}
        >
          <Icon name="folder" className="h-4 w-4" /> <span className="hidden sm:inline">Recent</span>
          <Icon name="down" className="h-3 w-3" />
        </button>
        <button onClick={onBackpack} title="Backpack: sprites, costumes and sounds to reuse" aria-label="Open the backpack" className={btn}>
          <Icon name="backpack" className="h-4 w-4" /> <span className="hidden sm:inline">Backpack</span>
        </button>
        <select
          aria-label="Load an example into this sprite"
          className="w-52 shrink-0 rounded-lg border border-neutral-300 bg-surface px-2 py-1.5 text-sm"
          defaultValue="" onChange={e => { e.target.value && onExample(e.target.value); e.target.value = "" }}
        >
          <option value="" disabled>Load example into this sprite…</option>
          {Object.keys(EXAMPLES).map(k => <option key={k}>{k}</option>)}
        </select>
        <button
          onClick={onToggleDark} title={dark ? "Switch to light mode" : "Switch to dark mode"} aria-label="Toggle dark mode"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
        ><Icon name={dark ? "sun" : "moon"} className="h-5 w-5" /></button>
        <button
          onClick={() => setHelp(true)} title="Help & about" aria-label="Help and about"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
        ><Icon name="help" className="h-5 w-5" /></button>
      </div>
      {recentOpen && createPortal(
        <div
          ref={recentRef} role="menu" aria-label="Recent projects"
          style={{ position: "fixed", top: menuAt.top, left: menuAt.left }}
          className="z-50 w-64 rounded-lg border border-neutral-200 bg-surface py-1 shadow-lg"
        >
          {recent.length === 0 ? (
            <div className="px-3 py-2 text-sm text-neutral-500">No recent projects</div>
          ) : (
            recent.map(r => (
              <div key={r.id} className="flex items-center gap-1 px-2 py-1 hover:bg-neutral-100">
                <button
                  onClick={() => { onOpenRecent(r.id); setRecentOpen(false) }}
                  className="flex-1 truncate text-left text-sm text-neutral-700"
                  title={r.name}
                >{r.name}</button>
                <span className="shrink-0 text-[10px] text-neutral-400">{new Date(r.savedAt).toLocaleDateString()}</span>
                <button onClick={() => onDeleteRecent(r.id)} title="Remove from recent" aria-label="Remove from recent" className="rounded p-1 text-neutral-400 hover:bg-neutral-200 hover:text-neutral-700">
                  <Icon name="trash" className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>,
        document.body,
      )}
      {help && <HelpDialog onClose={() => setHelp(false)} />}
    </>
  )
}
