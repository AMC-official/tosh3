import { Decoration, DecorationSet, EditorView } from "@codemirror/view"
import { StateEffect, StateField } from "@codemirror/state"

export interface EditorError { line: number; message: string }
/** Mark the lines with syntax errors (pass an empty array to clear them all). */
export const setErrors = StateEffect.define<EditorError[]>()

const field = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes) // the markers follow the lines while you type
    for (const e of tr.effects) {
      if (!e.is(setErrors)) continue
      const ranges = []
      const seen = new Set<number>()
      for (const err of [...e.value].sort((a, b) => a.line - b.line)) {
        const n = Math.min(Math.max(1, err.line), tr.state.doc.lines)
        if (seen.has(n)) continue // one marker per line, but every message stays in the status bar
        seen.add(n)
        ranges.push(Decoration.line({ class: "tosh-error-line", attributes: { title: err.message } }).range(tr.state.doc.line(n).from))
      }
      return ranges.length ? Decoration.set(ranges, true) : Decoration.none
    }
    return deco
  },
  provide: f => EditorView.decorations.from(f),
})

const theme = EditorView.baseTheme({
  ".tosh-error-line": { backgroundColor: "rgba(239, 68, 68, 0.14)", boxShadow: "inset 3px 0 0 #ef4444" },
})

export const errorLines = () => [field, theme]
