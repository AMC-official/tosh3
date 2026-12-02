import { autocompletion, acceptCompletion, Completion, CompletionContext, CompletionResult } from "@codemirror/autocomplete"
import { keymap, EditorView } from "@codemirror/view"
import { Prec, type EditorState } from "@codemirror/state"
import { indentMore } from "@codemirror/commands"
import { patterns } from "../lang/grammar-info"
import { defsField } from "./defs-state"
import { highlightLine } from "./highlight"

interface Entry { tpl: string; detail: string; mouth: boolean; elseMouth: boolean }

// one entry per distinct block template that can start a line
const seen = new Set<string>()
const statements = patterns.filter(p => {
  const key = p.tpl + (p.elseMouth ? "/else" : "")
  if (!p.statement || seen.has(key)) return false
  seen.add(key)
  return true
})

const words = (s: string) => s.toLowerCase().split(/\s+/).filter(Boolean)
// quotes and trailing punctuation are noise when someone types a block by hand: `say hello` should find "say 'hello'"
const bare = (w: string) => w.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "") || w

/**
 * How well the words typed so far match a block template, or null when they don't fit at all.
 *
 * Every typed word must be a prefix of a template word, in order, but words in between may be
 * skipped — so typing `pen` still offers "set pen size to 10", and `cw` offers
 * "turn cw 10 degrees". Lower scores rank first: matching the template's first word, keeping the
 * typed words next to each other and leaving few words over all count as better matches.
 */
function score(tpl: string[], typed: string[]): number | null {
  const t = tpl.map(bare)
  const want = typed.map(bare)
  let best: number | null = null
  for (let start = 0; start < t.length; start++) {
    if (!t[start].startsWith(want[0])) continue
    let pos = start
    let gaps = 0
    let fits = true
    for (let i = 1; i < want.length; i++) {
      let j = pos + 1
      while (j < t.length && !t[j].startsWith(want[i])) j++
      if (j >= t.length) { fits = false; break }
      gaps += j - pos - 1
      pos = j
    }
    if (!fits) continue
    const s = start * 10 + gaps * 4 + (t.length - want.length)
    if (best === null || s < best) best = s
  }
  return best
}

/** The suggestion text, coloured with the editor's grammar-driven `.tosh-*` classes. */
function coloredLabel(text: string, state: EditorState): HTMLElement {
  const el = document.createElement("span")
  el.className = "cm-tosh-suggestion"
  let at = 0
  for (const s of highlightLine(text, state.field(defsField))) {
    if (s.from > at) el.append(text.slice(at, s.from))
    const span = document.createElement("span")
    span.className = s.cls
    span.textContent = text.slice(s.from, s.to)
    el.append(span)
    at = s.to
  }
  if (at < text.length) el.append(text.slice(at))
  return el
}

function toCompletion(e: Entry): Completion {
  return {
    label: e.tpl,
    detail: e.detail,
    type: "keyword",
    apply: (view: EditorView, _c: Completion, from: number, to: number) => {
      const ind = /^\s*/.exec(view.state.doc.lineAt(from).text)![0]
      const body = ind + "  "
      let insert = e.tpl
      let cursor = from + insert.length
      if (e.mouth || e.elseMouth) {
        insert += "\n" + body
        cursor = from + insert.length
        if (e.elseMouth) insert += "\n" + ind + "else\n" + body
        insert += "\n" + ind + "end"
      }
      view.dispatch({ changes: { from, to, insert }, selection: { anchor: cursor } })
    },
  }
}

function entries(vars: string[], lists: string[], custom: { parts: any[] }[]): Entry[] {
  const out: Entry[] = []
  for (const p of statements) {
    const base = { detail: p.cat + (p.elseMouth ? " · else" : ""), mouth: p.mouth, elseMouth: p.elseMouth }
    if (p.tpl.includes("@var") || p.tpl.includes("@list")) {
      const names = p.tpl.includes("@var") ? vars : lists // blocks using a variable/list are offered per declared name
      for (const n of names.slice(0, 8)) out.push({ ...base, tpl: p.tpl.replace(/@var|@list/g, n) })
    } else out.push({ ...base, tpl: p.tpl })
  }
  for (const d of custom) {
    const t = d.parts.map(x => ("w" in x ? x.w : "10")).join(" ")
    out.push({ tpl: t, detail: "custom", mouth: false, elseMouth: false })
  }
  out.push({ tpl: "define myblock (input)", detail: "custom", mouth: true, elseMouth: false })
  return out
}

function source(cx: CompletionContext): CompletionResult | null {
  const line = cx.state.doc.lineAt(cx.pos)
  const typed = line.text.slice(0, cx.pos - line.from).trimStart()
  if (!typed && !cx.explicit) return null
  const typedWords = words(typed)
  const defs = cx.state.field(defsField)
  const ranked: { entry: Entry; rank: number }[] = []
  for (const entry of entries(defs.vars, defs.lists, defs.custom)) {
    const rank = typedWords.length ? score(words(entry.tpl), typedWords) : 0
    if (rank !== null) ranked.push({ entry, rank })
  }
  if (!ranked.length) return null
  ranked.sort((a, b) => a.rank - b.rank)
  return {
    from: line.from + /^\s*/.exec(line.text)![0].length,
    options: ranked.slice(0, 40).map(r => toCompletion(r.entry)),
    filter: false,
  }
}

/** Suggestions while typing at the start of a line; Tab accepts (like the original Tosh). */
export function toshAutocomplete() {
  return [
    autocompletion({
      override: [source],
      activateOnTyping: true,
      // Options are drawn by coloredLabel with the editor's syntax classes, so every one carries a class
      // that hides the plain label (it stays in the DOM for the list's own bookkeeping and screen
      // readers). Position 40 keeps the category icon (20) first and the block text before the label (50).
      optionClass: () => "tosh-completion",
      addToOptions: [{ position: 40, render: (c, state) => coloredLabel(c.label, state) }],
    }),
    Prec.highest(keymap.of([{ key: "Tab", run: v => acceptCompletion(v) || indentMore(v) }])),
  ]
}
