import { useEffect, useRef, useState } from "react"
import { EditorView, basicSetup } from "codemirror"
import { search } from "@codemirror/search"
import { Compartment } from "@codemirror/state"
import { toshIndentation } from "../editor/indent"
import { semanticHighlight } from "../editor/semantic-highlight"
import { toshAutocomplete } from "../editor/autocomplete"
import { setDefs, type EditorDefs } from "../editor/defs-state"
import { errorLines, setError } from "../editor/error-lines"
import { parseTosh } from "../lang/parse"

interface Props {
  doc: string
  /** change this to replace the document (switching sprite, loading an example...) */
  docKey: string
  defs: EditorDefs
  dark: boolean
  onChange: (text: string) => void
}

const themeSlot = new Compartment()
const light = EditorView.theme({}, { dark: false })
const darkTheme = EditorView.theme({
  "&": { backgroundColor: "#1c1c24", color: "#e4e4ec" },
  ".cm-content": { caretColor: "#e4e4ec" },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "#e4e4ec" },
  ".cm-gutters": { backgroundColor: "#15151b", color: "#6b6b7a", borderRight: "1px solid #2c2c37" },
  ".cm-activeLine": { backgroundColor: "#23232d" },
  ".cm-activeLineGutter": { backgroundColor: "#23232d" },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": { backgroundColor: "#3b3b5c" },
  ".cm-tooltip": { backgroundColor: "#20202a", border: "1px solid #3b3b48", color: "#e4e4ec" },
  ".cm-tooltip-autocomplete ul li[aria-selected]": { backgroundColor: "#372c66", color: "#fff" },
  ".cm-completionDetail": { color: "#9a9aa8" },
}, { dark: true })

export default function Editor({ doc, docKey, defs, dark, onChange }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const [error, setErrorMsg] = useState<string | null>(null)
  const view = useRef<EditorView | null>(null)
  const cb = useRef(onChange)
  cb.current = onChange
  const latest = useRef({ doc, defs, dark })
  latest.current = { doc, defs, dark }

  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      doc: latest.current.doc,
      extensions: [
        basicSetup,
        search(),
        themeSlot.of(latest.current.dark ? darkTheme : light),
        toshIndentation(),
        semanticHighlight(),
        toshAutocomplete(),
        errorLines(),
        EditorView.updateListener.of(u => u.docChanged && cb.current(u.state.doc.toString())),
        EditorView.theme({ "&": { height: "100%" }, ".cm-scroller": { fontFamily: "ui-monospace, monospace" } }),
      ],
    })
    v.dispatch({ effects: setDefs.of(latest.current.defs) })
    view.current = v
    return () => v.destroy()
  }, [])

  // swap the document when the sprite (or an external edit) changes
  useEffect(() => {
    const v = view.current
    if (v && v.state.doc.toString() !== latest.current.doc)
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: latest.current.doc } })
  }, [docKey])

  useEffect(() => {
    view.current?.dispatch({ effects: setDefs.of(defs) })
  }, [defs])

  useEffect(() => {
    view.current?.dispatch({ effects: themeSlot.reconfigure(dark ? darkTheme : light) })
  }, [dark])

  // Keep the line being typed above the on-screen keyboard: when the visual viewport shrinks
  // (keyboard opens) the editor is shorter, so scroll the caret into view again once it settles.
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const keep = () => {
      const v = view.current
      if (!v || !v.hasFocus) return
      v.dispatch({ effects: EditorView.scrollIntoView(v.state.selection.main.head, { y: "nearest", yMargin: 64 }) })
    }
    const soon = () => { keep(); setTimeout(keep, 180); setTimeout(keep, 420) }
    vv.addEventListener("resize", soon)
    vv.addEventListener("scroll", soon)
    return () => { vv.removeEventListener("resize", soon); vv.removeEventListener("scroll", soon) }
  }, [])

  // live syntax check (debounced): marks the offending line and shows the message under the editor
  useEffect(() => {
    const t = setTimeout(() => {
      const v = view.current
      if (!v) return
      const text = latest.current.doc
      const r = text.trim() ? parseTosh(text, { vars: defs.vars, lists: defs.lists }) : null
      setErrorMsg(r && !r.ok ? r.error : null)
      v.dispatch({ effects: setError.of(r && !r.ok ? { line: r.line, message: r.error } : null) })
    }, 450)
    return () => clearTimeout(t)
  }, [doc, defs])

  const jumpToError = () => {
    const v = view.current
    if (!v || !error) return
    // parse to get the error line
    const r = parseTosh(latest.current.doc, { vars: latest.current.defs.vars, lists: latest.current.defs.lists })
    if (r && !r.ok) {
      const line = Math.min(Math.max(1, r.line), v.state.doc.lines)
      const pos = v.state.doc.line(line).from
      v.dispatch({ selection: { anchor: pos }, scrollIntoView: true })
      v.focus()
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div ref={host} className="min-h-0 flex-1 overflow-auto" />
      <div
        role="status" aria-live="polite"
        className={`border-t px-3 py-1 text-xs ${error ? "cursor-pointer border-red-300 bg-red-50 font-medium text-red-700 hover:bg-red-100" : "border-neutral-200 bg-neutral-50 text-neutral-500"}`}
        onClick={error ? jumpToError : undefined}
        title={error ? "Click to jump to the error" : undefined}
      >
        {error ?? "No syntax errors"}
      </div>
    </div>
  )
}
