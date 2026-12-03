/**
 * CodeMirror decorations for the grammar-driven colours in `editor/highlight.ts`.
 * The colours themselves are the global `.tosh-*` classes in `index.css`, shared with the
 * block previews in the help dialog and the custom-block list.
 */
import { Decoration, DecorationSet, EditorView, ViewPlugin, ViewUpdate } from "@codemirror/view"
import { RangeSetBuilder } from "@codemirror/state"
import { customPatterns, highlightLine } from "./highlight"
import { defsField, setDefs } from "./defs-state"

/**
 * Inline style that paints a colour literal in its own colour, with readable text on top.
 * Deliberately no padding: the mark must not change the width of the line, or the caret
 * positions CodeMirror measures would drift from the text.
 */
function swatch(hex: string): string {
  const digits = hex.replace("#", "")
  const full = digits.length === 3 ? digits.split("").map(c => c + c).join("") : digits
  const [r, g, b] = [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16) / 255)
  const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  const luminance = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
  // 0.179 is where black and white text reach the same contrast against the swatch, so this
  // picks the more readable of the two (mid colours like #e5484d fail AA with white).
  return `background-color:${hex};color:${luminance > 0.179 ? "#101014" : "#ffffff"};border-radius:2px`
}

function decorate(view: EditorView): DecorationSet {
  const spans = []
  const defs = view.state.field(defsField)
  const custom = customPatterns(defs)
  for (let n = 1; n <= view.state.doc.lines; n++) {
    const line = view.state.doc.line(n)
    spans.push(...highlightLine(line.text, defs, line.from, custom))
  }
  spans.sort((a, b) => a.from - b.from)
  const b = new RangeSetBuilder<Decoration>()
  let last = 0
  for (const s of spans) {
    if (s.from < last) continue
    b.add(s.from, s.to, Decoration.mark({ class: s.cls, attributes: s.color ? { style: swatch(s.color) } : undefined }))
    last = s.to
  }
  return b.finish()
}

export function semanticHighlight() {
  const plugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet
      constructor(view: EditorView) { this.decorations = decorate(view) }
      update(u: ViewUpdate) {
        if (u.docChanged || u.transactions.some(tr => tr.effects.some(e => e.is(setDefs)))) this.decorations = decorate(u.view)
      }
    },
    { decorations: v => v.decorations },
  )
  return [defsField, plugin]
}
