import { useRef, useState } from "react"
import { EXAMPLES } from "../project/examples"
import HelpDialog from "./HelpDialog"
import { Icon } from "./Icons"

interface Props {
  dark: boolean
  onToggleDark(): void
  onOpen(file: File): void
  onDownload(): void
  onExample(name: string): void
  projectName: string
  canUndo: boolean
  canRedo: boolean
  onUndo(): void
  onRedo(): void
  /** Start over with a fresh project (the autosave is replaced too). */
  onNew(): void
  onBackpack(): void
  /** Open the local library of saved projects. */
  onProjects(): void
  /** Open the built-in asset library. */
  onAssets(): void
  /** Open the snippet library. */
  onSnippets(): void
  /** Open the version history (named snapshots + diff). */
  onVersions(): void
  /** Export the project as a standalone HTML file. */
  onExportHtml(): void
}

const btn = "flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-neutral-100 px-2.5 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-200 sm:px-3"

export default function Toolbar({ dark, onToggleDark, onOpen, onDownload, onExample, projectName, canUndo, canRedo, onUndo, onRedo, onNew, onBackpack, onProjects, onAssets, onSnippets, onVersions, onExportHtml }: Props) {
  const file = useRef<HTMLInputElement>(null)
  const [help, setHelp] = useState(false)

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
        <button onClick={onNew} title="New project: start over, replacing the autosave" aria-label="New project" className={btn}>
          <Icon name="newFile" className="h-4 w-4" /> <span className="hidden min-[1800px]:inline">New</span>
        </button>
        <div className="flex shrink-0 items-center gap-1">
          <button
            onClick={onUndo} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo"
            className={`${btn} disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-neutral-100`}
          ><Icon name="undo" className="h-4 w-4" /> <span className="hidden min-[1800px]:inline">Undo</span></button>
          <button
            onClick={onRedo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo"
            className={`${btn} disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-neutral-100`}
          ><Icon name="redo" className="h-4 w-4" /> <span className="hidden min-[1800px]:inline">Redo</span></button>
        </div>
        <button onClick={onProjects} title="My projects: the projects saved on this device" aria-label="My projects" className={btn}>
          <Icon name="library" className="h-4 w-4" /> <span className="hidden min-[1800px]:inline">Projects</span>
        </button>
        <button onClick={() => file.current?.click()} title="Open a Scratch project" aria-label="Open a Scratch project" className={btn}>
          <Icon name="folder" className="h-4 w-4" /> <span className="hidden min-[1800px]:inline">Open</span>
        </button>
        <input ref={file} type="file" hidden accept=".sb3,.sb2,.sb" onChange={e => { const f = e.target.files?.[0]; if (f) onOpen(f); e.target.value = "" }} />
        <button onClick={onDownload} title="Save the project as .sb3" aria-label="Save the project as .sb3" className={btn}>
          <Icon name="download" className="h-4 w-4" /> <span className="hidden min-[1800px]:inline">Save .sb3</span>
        </button>
        <button onClick={onExportHtml} title="Export the project as a standalone HTML file" aria-label="Export the project as a standalone HTML file" className={btn}>
          <Icon name="image" className="h-4 w-4" /> <span className="hidden min-[1800px]:inline">Export HTML</span>
        </button>
        <button onClick={onBackpack} title="Backpack: sprites, costumes and sounds to reuse" aria-label="Open the backpack" className={btn}>
          <Icon name="backpack" className="h-4 w-4" /> <span className="hidden min-[1800px]:inline">Backpack</span>
        </button>
        <button onClick={onAssets} title="Asset library: ready-to-use sprites, costumes, backdrops and sounds" aria-label="Open the asset library" className={btn}>
          <Icon name="assets" className="h-4 w-4" /> <span className="hidden min-[1800px]:inline">Assets</span>
        </button>
        <button onClick={onSnippets} title="Snippets: reusable code fragments" aria-label="Open the snippet library" className={btn}>
          <Icon name="code" className="h-4 w-4" /> <span className="hidden min-[1800px]:inline">Snippets</span>
        </button>
        <button onClick={onVersions} title="Version history: named snapshots and diffs" aria-label="Open version history" className={btn}>
          <Icon name="history" className="h-4 w-4" /> <span className="hidden min-[1800px]:inline">Versions</span>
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
      {help && <HelpDialog onClose={() => setHelp(false)} />}
    </>
  )
}
