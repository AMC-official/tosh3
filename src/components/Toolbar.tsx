import { useRef, useState } from "react"
import { EXAMPLES } from "../project/examples"
import HelpDialog from "./HelpDialog"
import { FlagGlyph, Icon } from "./Icons"

interface Props {
  dark: boolean
  onToggleDark(): void
  onOpen(file: File): void
  onDownload(): void
  onExample(name: string): void
}

const btn = "flex items-center gap-1.5 rounded-lg bg-neutral-100 px-2.5 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-200 sm:px-3"

export default function Toolbar({ dark, onToggleDark, onOpen, onDownload, onExample }: Props) {
  const file = useRef<HTMLInputElement>(null)
  const [help, setHelp] = useState(false)
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-b border-neutral-200 bg-surface px-2 py-2 sm:gap-3 sm:px-3">
        <div className="flex items-center gap-2">
          <FlagGlyph className="h-6 w-6" />
          <span className="text-base font-semibold tracking-tight sm:text-lg">tosh3</span>
        </div>
        <button onClick={() => file.current?.click()} title="Open a Scratch project" aria-label="Open a Scratch project" className={btn}>
          <Icon name="folder" className="h-4 w-4" /> <span className="hidden sm:inline">Open</span>
        </button>
        <input ref={file} type="file" hidden accept=".sb3,.sb2,.sb" onChange={e => { const f = e.target.files?.[0]; if (f) onOpen(f); e.target.value = "" }} />
        <button onClick={onDownload} title="Save the project as .sb3" aria-label="Save the project as .sb3" className={btn}>
          <Icon name="download" className="h-4 w-4" /> <span className="hidden sm:inline">Save .sb3</span>
        </button>
        <button
          onClick={() => setHelp(true)} title="Help & about" aria-label="Help and about"
          className="ml-auto flex h-9 w-9 items-center justify-center rounded-lg bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
        ><Icon name="help" className="h-5 w-5" /></button>
        <button
          onClick={onToggleDark} title={dark ? "Switch to light mode" : "Switch to dark mode"} aria-label="Toggle dark mode"
          className="flex h-9 w-9 items-center justify-center rounded-lg bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
        ><Icon name={dark ? "sun" : "moon"} className="h-5 w-5" /></button>
        <select
          aria-label="Load an example into this sprite"
          className="order-last w-full rounded-lg border border-neutral-300 bg-surface px-2 py-1.5 text-sm sm:order-none sm:w-auto"
          defaultValue="" onChange={e => { e.target.value && onExample(e.target.value); e.target.value = "" }}
        >
          <option value="" disabled>Load example into this sprite…</option>
          {Object.keys(EXAMPLES).map(k => <option key={k}>{k}</option>)}
        </select>
      </div>
      {help && <HelpDialog onClose={() => setHelp(false)} />}
    </>
  )
}
