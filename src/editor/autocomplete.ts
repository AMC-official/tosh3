import { autocompletion, acceptCompletion, Completion, CompletionContext } from "@codemirror/autocomplete"
import { keymap, EditorView } from "@codemirror/view"
import { Prec } from "@codemirror/state"
import { indentMore } from "@codemirror/commands"
import { patterns } from "../lang/grammar-info"
import { defsField } from "./defs-state"

interface Entry { tpl: string; label: string; detail: string; mouth: boolean; elseMouth: boolean }

// one entry per distinct block template that can start a line
const seen = new Set<string>()
const statements = patterns.filter(p => {
  const key = p.tpl + (p.elseMouth ? "/else" : "")
  if (!p.statement || seen.has(key)) return false
  seen.add(key)
  return true
})

function toCompletion(e: Entry): Completion {
  return {
    label: e.label,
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
    const base = { detail: p.cat, mouth: p.mouth, elseMouth: p.elseMouth }
    const label = (t: string) => t + (p.elseMouth ? " … else" : "")
    if (p.tpl.includes("@var") || p.tpl.includes("@list")) {
      const names = p.tpl.includes("@var") ? vars : lists // blocks using a variable/list are offered per declared name
      for (const n of names.slice(0, 8)) {
        const t = p.tpl.replace(/@var|@list/g, n)
        out.push({ ...base, tpl: t, label: label(t) })
      }
    } else out.push({ ...base, tpl: p.tpl, label: label(p.tpl) })
  }
  for (const d of custom) {
    const t = d.parts.map(x => ("w" in x ? x.w : "10")).join(" ")
    out.push({ tpl: t, label: t, detail: "custom", mouth: false, elseMouth: false })
  }
  out.push({ tpl: "define myblock (input)", label: "define myblock (input)", detail: "custom", mouth: true, elseMouth: false })
  return out
}

function source(cx: CompletionContext) {
  const line = cx.state.doc.lineAt(cx.pos)
  const m = /^(\s*)(.*)$/.exec(line.text.slice(0, cx.pos - line.from))!
  const typed = m[2].toLowerCase()
  if (!typed && !cx.explicit) return null
  const defs = cx.state.field(defsField)
  const options = entries(defs.vars, defs.lists, defs.custom)
    .filter(e => e.tpl.toLowerCase().startsWith(typed))
    .map(toCompletion)
  if (!options.length) return null
  return { from: line.from + m[1].length, options, filter: false }
}

/** Suggestions while typing at the start of a line; Tab accepts (like the original Tosh). */
export function toshAutocomplete() {
  return [
    autocompletion({ override: [source], activateOnTyping: true }),
    Prec.highest(keymap.of([{ key: "Tab", run: v => acceptCompletion(v) || indentMore(v) }])),
  ]
}
