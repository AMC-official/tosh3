import { useEffect, useMemo, useState } from "react"
import { patterns } from "../lang/grammar-info"
import { BLOCK_HELP, CATEGORY_NOTE, CUSTOM_HELP, EXPRESSION_HELP } from "./block-help"
import { Icon } from "./Icons"
import ToshSnippet from "./ToshSnippet"

type Tab = "about" | "guide" | "blocks"

const CATEGORIES: [string, string][] = [
  ["events", "Events"],
  ["motion", "Motion"],
  ["looks", "Looks"],
  ["sound", "Sound"],
  ["control", "Control"],
  ["sensing", "Sensing"],
  ["operators", "Operators"],
  ["variable", "Variables"],
  ["list", "Lists"],
  ["pen", "Pen"],
  ["custom", "Custom blocks"],
]

interface Row { syntax: string; desc: string }
interface Group { id: string; label: string; rows: Row[] }
const pretty = (tpl: string) => tpl.replace(/@var/g, "myVar").replace(/@list/g, "myList")

/** The grammar's real patterns, grouped by block category (deduplicated, descriptions attached). */
const BLOCKS: Group[] = (() => {
  const byCat = new Map<string, Row[]>()
  const seen = new Set<string>()
  for (const p of patterns) {
    const key = p.cat + "|" + p.tpl
    if (seen.has(key)) continue
    seen.add(key)
    const rows = byCat.get(p.cat) ?? []
    rows.push({ syntax: pretty(p.tpl), desc: BLOCK_HELP[p.tpl] ?? "" })
    byCat.set(p.cat, rows)
  }
  const ops = byCat.get("operators") ?? []
  for (const x of EXPRESSION_HELP) ops.push(x)
  byCat.set("operators", ops)
  byCat.set("custom", [...(byCat.get("custom") ?? []), ...CUSTOM_HELP])
  return CATEGORIES
    .map(([id, label]) => ({ id, label, rows: byCat.get(id) ?? [] }))
    .filter(g => g.rows.length > 0)
})()

const HAT_SAMPLE = `when flag clicked
  set score to 0
  repeat 10
    move 10 steps
    turn right 15 degrees
    change score by 1
  end
  if score > 5 then
    say 'High score!' for 2 secs
  end`

const tabBtn = "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors"

export default function HelpDialog({ onClose }: { onClose(): void }) {
  const [tab, setTab] = useState<Tab>("about")
  const [q, setQ] = useState("")

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", k)
    return () => window.removeEventListener("keydown", k)
  }, [onClose])

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (!needle) return BLOCKS
    return BLOCKS
      .map(g => ({ ...g, rows: g.rows.filter(r => `${r.syntax} ${r.desc}`.toLowerCase().includes(needle)) }))
      .filter(g => g.rows.length > 0)
  }, [q])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-modal="true" aria-labelledby="help-title" className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-neutral-200 bg-surface shadow-2xl">
        <div className="flex items-center gap-3 border-b border-neutral-200 px-4 py-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-100 text-violet-700"><Icon name="help" className="h-5 w-5" /></div>
          <div className="min-w-0">
            <h2 id="help-title" className="text-base font-semibold">Tosh3 — Help &amp; About</h2>
            <p className="truncate text-xs text-neutral-500">Text-to-Scratch 3.0 IDE</p>
          </div>
          <button onClick={onClose} title="Close" aria-label="Close help" className="ml-auto rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800">
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>

        <div className="flex gap-1 border-b border-neutral-200 px-3 py-2">
          {([["about", "About"], ["guide", "Quick guide"], ["blocks", "Blocks"]] as [Tab, string][]).map(([id, label]) => (
            <button
              key={id} onClick={() => setTab(id)}
              className={`${tabBtn} ${tab === id ? "bg-violet-100 text-violet-700" : "text-neutral-600 hover:bg-neutral-100"}`}
            >{label}</button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-auto p-4 text-sm leading-relaxed">
          {tab === "about" && (
            <div className="space-y-4">
              <section>
                <h3 className="mb-1 text-sm font-semibold">What this is</h3>
                <p>Tosh3 is a text-based editor for Scratch 3.0 projects. You type the scripts of each sprite, the editor compiles them to a real <code className="rounded bg-neutral-100 px-1">.sb3</code> project, and the official Scratch VM runs it on the stage on the right.</p>
              </section>
              <section>
                <h3 className="mb-1 text-sm font-semibold">How it works</h3>
                <ul className="list-disc space-y-1 pl-5">
                  <li>The code is parsed by a Nearley grammar with a Moo lexer, so errors are reported as data, never as a crash.</li>
                  <li>Each sprite's scripts become Scratch blocks; costumes and sounds are packed into the project's assets.</li>
                  <li>The stage is a sandboxed iframe running <code className="rounded bg-neutral-100 px-1">scratch-vm</code> + <code className="rounded bg-neutral-100 px-1">scratch-render</code> from the official packages.</li>
                  <li>Everything happens in your browser. Nothing is uploaded, and it keeps working offline after the first load.</li>
                </ul>
              </section>
              <section>
                <h3 className="mb-1 text-sm font-semibold">Version</h3>
                <p className="text-neutral-600">Tosh3 0.6 — Scratch 3.0 only. Projects you save open on scratch.mit.edu (File → Load from your computer).</p>
              </section>
            </div>
          )}

          {tab === "guide" && (
            <div className="space-y-4">
              <section>
                <h3 className="mb-1 text-sm font-semibold">1. Pick a sprite</h3>
                <p>The strip under the stage lists the sprites. Click one to select it; the Code tab shows that sprite's scripts. Use <b>Code / Sprite editor / Sounds</b> to switch what you are editing. Left panel: variables, lists and custom blocks for this sprite (or for all sprites).</p>
              </section>
              <section>
                <h3 className="mb-1 text-sm font-semibold">2. Type the scripts</h3>
                <p>A script starts with a hat such as <code className="rounded bg-neutral-100 px-1">when flag clicked</code>. C-blocks (repeat, if, forever) wrap their body and close with <code className="rounded bg-neutral-100 px-1">end</code>; the editor indents them for you.</p>
                <pre className="mt-2 overflow-auto rounded-lg bg-neutral-100 p-3 text-xs"><ToshSnippet text={HAT_SAMPLE} /></pre>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-neutral-600">
                  <li>Inputs go in parentheses: <code className="rounded bg-neutral-100 px-1">move (10 * 2) steps</code>; conditions in angle brackets: <code className="rounded bg-neutral-100 px-1">if (score &gt; 5) then</code> — either <code className="rounded bg-neutral-100 px-1">(…)</code> or <code className="rounded bg-neutral-100 px-1">&lt;…&gt;</code> work.</li>
                  <li>Text is quoted: <code className="rounded bg-neutral-100 px-1">say 'Hello!'</code>.</li>
                  <li>Variables are written bare: <code className="rounded bg-neutral-100 px-1">set score to 0</code>, <code className="rounded bg-neutral-100 px-1">change score by 1</code>, <code className="rounded bg-neutral-100 px-1">say (score)</code>.</li>
                  <li>Custom blocks: <code className="rounded bg-neutral-100 px-1">define wiggle (steps)</code> … <code className="rounded bg-neutral-100 px-1">end</code>, then call with <code className="rounded bg-neutral-100 px-1">wiggle 10</code>.</li>
                </ul>
              </section>
              <section>
                <h3 className="mb-1 text-sm font-semibold">3. Run it</h3>
                <p>The green flag compiles and starts the project, pause stops the runtime from stepping, and stop clears all threads. The line under the stage tells you whether the stage is loading, ready, running or paused.</p>
              </section>
              <section>
                <h3 className="mb-1 text-sm font-semibold">4. Sprite properties</h3>
                <p>Name, x/y, show/hide, size and direction update the live stage as you change them. Next to Direction:</p>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  <li><b>Turn around 180°</b> flips the heading to the opposite side.</li>
                  <li><b>Mirror</b> flips the sprite left ↔ right (it switches the rotation style to left-right).</li>
                </ul>
              </section>
              <section>
                <h3 className="mb-1 text-sm font-semibold">5. Console</h3>
                <p>The console under the stage logs every engine event: project loads, hats firing, broadcasts, clones, property changes, variable updates, key presses and stage clicks, plus say/think bubbles and errors. Filter by <b>engine / output / issues</b>, search the text, copy the visible lines, and turn auto-scroll off to read something while the project runs.</p>
              </section>
              <section>
                <h3 className="mb-1 text-sm font-semibold">6. Save and open</h3>
                <p><b>Save .sb3</b> downloads the project. <b>Open</b> loads <code className="rounded bg-neutral-100 px-1">.sb3</code>, and converts <code className="rounded bg-neutral-100 px-1">.sb2</code>/<code className="rounded bg-neutral-100 px-1">.sb</code> through the VM first. The moon/sun button switches the theme, and the example menu inserts ready-made scripts.</p>
              </section>
            </div>
          )}

          {tab === "blocks" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search blocks…" aria-label="Search blocks"
                  className="w-56 rounded-lg border border-neutral-300 bg-surface px-3 py-1.5 text-sm outline-none focus:border-blue-500"
                />
                <span className="text-xs text-neutral-500">{q ? `${groups.reduce((n, g) => n + g.rows.length, 0)} match(es)` : "Every block the grammar accepts, with what it does."}</span>
              </div>
              {groups.length === 0 && <p className="text-neutral-500">Nothing matches “{q}”.</p>}
              {groups.map(g => (
                <section key={g.id}>
                  <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: `var(--tosh-${g.id})` }} />
                    {g.label}
                  </h3>
                  {CATEGORY_NOTE[g.id] && <p className="mb-1 text-xs text-neutral-500">{CATEGORY_NOTE[g.id]}</p>}
                  <div className="overflow-hidden rounded-lg border border-neutral-200">
                    {g.rows.map((r, i) => (
                      <div key={r.syntax + i} className={`flex flex-col gap-0.5 px-3 py-1.5 sm:flex-row sm:items-baseline sm:gap-3 ${i % 2 ? "bg-neutral-50" : ""}`}>
                        <ToshSnippet text={r.syntax} className="shrink-0 text-xs" />
                        <span className="text-xs text-neutral-600">{r.desc}</span>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
              <p className="text-xs text-neutral-500">Anything written as <code className="rounded bg-neutral-100 px-1">10</code>, <code className="rounded bg-neutral-100 px-1">'hello'</code>, <code className="rounded bg-neutral-100 px-1">red</code> or <code className="rounded bg-neutral-100 px-1">&lt;&gt;</code> is a slot for your own value. Blocks in C-shapes take a body and need <code className="rounded bg-neutral-100 px-1">end</code>.</p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-neutral-200 px-4 py-2 text-xs text-neutral-500">
          <span>Dismiss with Escape or a click outside.</span>
          <button onClick={onClose} className="rounded-lg bg-neutral-100 px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-200">Close</button>
        </div>
      </div>
    </div>
  )
}
