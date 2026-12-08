import { useEffect, useMemo, useRef, useState } from "react"
import { fuzzyMatch } from "../search/fuzzy"
import { Icon, type IconName } from "./Icons"

/** One entry in the palette: a named action plus where it is listed and what to search it by. */
export interface Command {
  id: string
  label: string
  group: string
  /** Right-aligned hint, e.g. the keyboard shortcut. */
  hint?: string
  icon?: IconName
  /** Extra words that should find this command (synonyms, the object it acts on). */
  keywords?: string
  run(): void
}

interface Props {
  commands: Command[]
  onClose(): void
}

interface Hit {
  cmd: Command
  score: number
  /** Matched characters in the label, for the highlight. Empty when only keywords matched. */
  indices: number[]
}

/** Ranks commands for the query; a label match always beats a keyword-only match. */
function rank(commands: Command[], query: string): Hit[] {
  const q = query.trim()
  if (!q) return commands.map(cmd => ({ cmd, score: 0, indices: [] }))
  const hits: (Hit & { order: number })[] = []
  commands.forEach((cmd, order) => {
    const label = fuzzyMatch(q, cmd.label)
    const words = cmd.keywords ? fuzzyMatch(q, `${cmd.label} ${cmd.keywords}`) : null
    if (label) hits.push({ cmd, score: label.score, indices: label.indices, order })
    else if (words) hits.push({ cmd, score: words.score - 40, indices: [], order })
  })
  hits.sort((a, b) => b.score - a.score || a.order - b.order)
  return hits.map(({ cmd, score, indices }) => ({ cmd, score, indices }))
}

/** The matched characters, tinted with the app's violet accent (one node per run, not per letter). */
function Label({ text, indices }: { text: string; indices: number[] }) {
  if (!indices.length) return <>{text}</>
  const marked = new Set(indices)
  const parts: { text: string; mark: boolean }[] = []
  for (const [i, ch] of [...text].entries()) {
    const mark = marked.has(i)
    const last = parts[parts.length - 1]
    if (last && last.mark === mark) last.text += ch
    else parts.push({ text: ch, mark })
  }
  return (
    <>
      {parts.map((p, i) => p.mark
        ? <span key={i} className="font-semibold text-violet-700">{p.text}</span>
        : <span key={i}>{p.text}</span>)}
    </>
  )
}

/**
 * Cmd/Ctrl+K palette: type to fuzzy-filter every command, arrows to move, Enter to run.
 * It is a modal dialog, so focus moves into the search field, Tab cannot leave it while it
 * is open, and focus returns to whatever had it before once it closes.
 */
export default function CommandPalette({ commands, onClose }: Props) {
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const field = useRef<HTMLInputElement>(null)
  const hits = useMemo(() => rank(commands, query), [commands, query])

  // Focus in on open, and back where it came from on close — unless something else already
  // took focus (running a command can open a dialog, and that dialog should keep it).
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    field.current?.focus()
    return () => {
      const now = document.activeElement
      if (!now || now === document.body) before?.focus?.()
    }
  }, [])

  // A new query starts again at the top of the list.
  useEffect(() => { setActive(0) }, [query])

  // Keep the highlighted row visible while arrowing through a long list.
  useEffect(() => {
    document.getElementById(`command-option-${active}`)?.scrollIntoView({ block: "nearest" })
  }, [active, hits.length])

  const run = (hit: Hit | undefined) => {
    if (!hit) return
    onClose()
    hit.cmd.run()
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || (e.ctrlKey && e.key.toLowerCase() === "n")) {
      e.preventDefault()
      setActive(i => Math.min(hits.length - 1, i + 1))
    } else if (e.key === "ArrowUp" || (e.ctrlKey && e.key.toLowerCase() === "p")) {
      e.preventDefault()
      setActive(i => Math.max(0, i - 1))
    } else if (e.key === "Home") {
      e.preventDefault()
      setActive(0)
    } else if (e.key === "End") {
      e.preventDefault()
      setActive(Math.max(0, hits.length - 1))
    } else if (e.key === "Enter") {
      e.preventDefault()
      run(hits[active])
    } else if (e.key === "Escape") {
      e.preventDefault()
      e.stopPropagation()
      onClose()
    } else if (e.key === "Tab") {
      e.preventDefault() // the search field is the only stop; Tab must not reach the page behind
    }
  }

  // With no query the commands are listed by group; a search shows one ranked list instead, so the
  // best match is first and the headings do not repeat. `index` always follows the visual order,
  // which keeps the highlight and aria-activedescendant lined up with the arrow keys.
  const groups = useMemo(() => {
    if (query.trim()) return [{ group: "", items: hits.map((hit, index) => ({ hit, index })) }]
    const out: { group: string; items: { hit: Hit; index: number }[] }[] = []
    hits.forEach((hit, index) => {
      const last = out[out.length - 1]
      if (last && last.group === hit.cmd.group) last.items.push({ hit, index })
      else out.push({ group: hit.cmd.group, items: [{ hit, index }] })
    })
    return out
  }, [hits, query])

  return (
    <div
      role="dialog" aria-modal="true" aria-label="Command palette"
      onClick={onClose}
      className="fixed inset-0 z-[70] flex items-start justify-center bg-black/30 px-3 pt-[10vh]"
      style={{ paddingBottom: "max(0.75rem, var(--safe-bottom))" }}
    >
      <div
        onClick={e => e.stopPropagation()}
        className="flex max-h-[72vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-surface shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-neutral-100 px-3">
          <Icon name="search" className="h-4 w-4 shrink-0 text-neutral-400" />
          <input
            ref={field}
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            role="combobox" aria-expanded="true" aria-controls="command-list" aria-autocomplete="list"
            aria-activedescendant={hits.length ? `command-option-${active}` : undefined}
            aria-label="Search commands"
            placeholder="Type a command…"
            autoComplete="off" spellCheck={false}
            className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-neutral-400"
          />
          <kbd className="rounded border border-neutral-200 px-1.5 py-0.5 text-[10px] font-medium text-neutral-500">esc</kbd>
        </div>

        <ul id="command-list" role="listbox" aria-label="Commands" className="min-h-0 flex-1 overflow-auto py-1">
          {groups.map(g => (
            <li key={g.group || "results"} role="presentation">
              {g.group && (
                <div className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-400">{g.group}</div>
              )}
              <ul role="group" aria-label={g.group || "Matching commands"}>
                {g.items.map(({ hit, index }) => (
                  <li
                    key={hit.cmd.id}
                    id={`command-option-${index}`}
                    role="option"
                    aria-selected={index === active}
                    onMouseMove={() => setActive(index)}
                    onClick={() => run(hit)}
                    className={`mx-1 flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${
                      index === active ? "bg-violet-100 text-violet-900" : "text-neutral-700 hover:bg-neutral-100"
                    }`}
                  >
                    {hit.cmd.icon && <Icon name={hit.cmd.icon} className="h-4 w-4 shrink-0 opacity-70" />}
                    <span className="min-w-0 flex-1 truncate"><Label text={hit.cmd.label} indices={hit.indices} /></span>
                    {hit.cmd.hint && (
                      <kbd className={`shrink-0 rounded border px-1 text-[10px] ${index === active ? "border-violet-300 text-violet-700" : "border-neutral-200 text-neutral-500"}`}>
                        {hit.cmd.hint}
                      </kbd>
                    )}
                  </li>
                ))}
              </ul>
            </li>
          ))}
          {hits.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-neutral-500">No commands match “{query.trim()}”</li>
          )}
        </ul>

        <div className="flex items-center justify-between gap-2 border-t border-neutral-100 px-3 py-1.5 text-[11px] text-neutral-500">
          <span>↑↓ choose · ↵ run · esc close</span>
          <span className="tabular-nums">{hits.length} command{hits.length === 1 ? "" : "s"}</span>
        </div>
      </div>
    </div>
  )
}
