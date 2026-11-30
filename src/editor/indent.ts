import { Extension, EditorState, Prec } from "@codemirror/state"
import { EditorView, keymap } from "@codemirror/view"
import { indentService, indentUnit, getIndentUnit } from "@codemirror/language"
import { insertNewlineAndIndent } from "@codemirror/commands"
import { code, isEnd, isElse, indentDepth } from "../lang/format"

/** Tosh-style indentation: 2 spaces per block level, `end`/`else` outdented. */
const toshIndentService = indentService.of((cx, pos) => {
  // With simulateBreak (Enter key) `line` is the text after the cursor and
  // line.from === pos; otherwise it's the line being re-indented.
  const line = cx.lineAt(pos, 1)
  const before = cx.state.doc.sliceString(0, line.from)
  return indentDepth(before, line.text) * getIndentUnit(cx.state)
})

/** Re-indent the current line as soon as it becomes exactly `end` or `else`. */
const electricEnd = EditorState.transactionFilter.of(tr => {
  if (!tr.docChanged || !tr.isUserEvent("input.type")) return tr
  const head = tr.newSelection.main.head
  const line = tr.newDoc.lineAt(head)
  const t = code(line.text)
  if (!(isEnd(t) || isElse(t)) || head !== line.to) return tr
  const unit = getIndentUnit(tr.startState)
  const want = " ".repeat(indentDepth(tr.newDoc.sliceString(0, line.from), line.text) * unit)
  const have = /^[ \t]*/.exec(line.text)![0]
  if (want === have) return tr
  return [
    tr,
    {
      changes: { from: line.from, to: line.from + have.length, insert: want },
      selection: { anchor: line.from + want.length + line.text.length - have.length },
      sequential: true,
    },
  ]
})

export function toshIndentation(): Extension {
  return [
    indentUnit.of("  "),
    EditorState.tabSize.of(2),
    toshIndentService,
    electricEnd,
    // Enter -> new line indented by the service above
    Prec.high(keymap.of([{ key: "Enter", run: insertNewlineAndIndent }])),
  ]
}
