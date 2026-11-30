import { Decoration, DecorationSet, EditorView } from "@codemirror/view"
import { StateEffect, StateField } from "@codemirror/state"

export interface EditorError { line: number; message: string }
/** Mark one line as having a syntax error (or pass null to clear it). */
export const setError = StateEffect.define<EditorError | null>()

const field = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes) // the marker follows the line while you type
    for (const e of tr.effects) {
      if (!e.is(setError)) continue
      if (!e.value) return Decoration.none
      const n = Math.min(Math.max(1, e.value.line), tr.state.doc.lines)
      const from = tr.state.doc.line(n).from
      return Decoration.set([Decoration.line({ class: "tosh-error-line", attributes: { title: e.value.message } }).range(from)])
    }
    return deco
  },
  provide: f => EditorView.decorations.from(f),
})

const theme = EditorView.baseTheme({
  ".tosh-error-line": { backgroundColor: "rgba(239, 68, 68, 0.14)", boxShadow: "inset 3px 0 0 #ef4444" },
})

export const errorLines = () => [field, theme]
