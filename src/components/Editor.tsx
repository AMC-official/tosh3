import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react"
import { EditorView, basicSetup } from "codemirror"
import { search } from "@codemirror/search"
import { Compartment } from "@codemirror/state"
import { toshIndentation } from "../editor/indent"
import { semanticHighlight } from "../editor/semantic-highlight"
import { toshAutocomplete } from "../editor/autocomplete"
import { setDefs, type EditorDefs } from "../editor/defs-state"
import { errorLines, setErrors, type EditorError } from "../editor/error-lines"
import { customPatterns, highlightLine, type Span } from "../editor/highlight"

interface Props {
  doc: string
  /** change this to replace the document (switching sprite, loading an example...) */
  docKey: string
  defs: EditorDefs
  dark: boolean
  onChange: (text: string) => void
  /**
   * Parse for the live syntax check. App passes the compiler worker's checker, so typing never runs
   * nearley on this thread. Resolves `null` when a newer check replaced this one.
   */
  check: (text: string, defs: EditorDefs) => Promise<EditorError[] | null>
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

/**
 * The minimap is drawn from the same grammar-driven highlight as the editor, so its colours
 * follow the real block categories. Colours come from the live theme's CSS variables, which
 * differ between light and dark: the cache is keyed by the theme so a toggle repaints correctly.
 */
const tokens = new Map<string, string>()
function toshColor(cls: string, dark: boolean): string {
  const key = (dark ? "d:" : "l:") + cls
  let color = tokens.get(key)
  if (color === undefined) {
    color = cls.startsWith("tosh-") ? getComputedStyle(document.documentElement).getPropertyValue(`--${cls}`).trim() : ""
    tokens.set(key, color)
  }
  return color || (dark ? "#5b5b6b" : "#c9c9d3")
}

/** Token spans per line, cached by text so dragging the minimap never re-lexes the document. */
const spansByLine = new Map<string, Span[]>()
function lineSpans(text: string, defs: EditorDefs, custom: ReturnType<typeof customPatterns>): Span[] {
  let spans = spansByLine.get(text)
  if (!spans) {
    spans = highlightLine(text, defs, 0, custom)
    if (spansByLine.size > 4000) spansByLine.clear()
    spansByLine.set(text, spans)
  }
  return spans
}

/**
 * Paints the whole document into the minimap, with the part that is on screen outlined.
 * Each line becomes one thin row; its tokens keep the editor's colours, so blocks, strings,
 * comments and variables are recognisable at a glance.
 */
function drawMinimap(canvas: HTMLCanvasElement, view: EditorView, defs: EditorDefs, dark: boolean) {
  const w = canvas.clientWidth
  const h = canvas.clientHeight
  if (!w || !h) return
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const pw = Math.round(w * dpr)
  const ph = Math.round(h * dpr)
  if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph }
  const ctx = canvas.getContext("2d")
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)

  const doc = view.state.doc
  const rowH = minimapRowHeight(h, doc.lines)
  const contentH = rowH * doc.lines
  const custom = customPatterns(defs)
  const colW = 1.15
  const left = 3

  for (let n = 1; n <= doc.lines; n++) {
    const text = doc.line(n).text
    if (!text.trim()) continue // blank lines stay empty, so gaps between scripts read clearly
    const y = (n - 1) * rowH
    for (const s of lineSpans(text, defs, custom)) {
      const x = left + s.from * colW
      if (x >= w) break
      ctx.fillStyle = toshColor(s.cls, dark)
      ctx.fillRect(x, y, Math.min(Math.max(1, (s.to - s.from) * colW), w - x), Math.max(1, rowH * 0.8))
    }
  }

  // The viewport indicator, in minimap coordinates. When the whole document is on screen there
  // is nothing to indicate, and tinting the map would only hide the colours.
  const sc = view.scrollDOM
  const scrollable = sc.scrollHeight - sc.clientHeight
  if (scrollable <= 0) return
  const height = Math.max(6, (sc.clientHeight / sc.scrollHeight) * contentH)
  const top = (sc.scrollTop / scrollable) * (contentH - height)
  ctx.fillStyle = dark ? "rgba(167,139,250,0.16)" : "rgba(124,58,237,0.12)"
  ctx.fillRect(0, top, w, height)
  ctx.strokeStyle = dark ? "rgba(167,139,250,0.55)" : "rgba(124,58,237,0.45)"
  ctx.lineWidth = 1
  ctx.strokeRect(0.5, top + 0.5, w - 1, Math.max(1, height - 1))
}

/** Rows stay compact for short files and shrink to fit once the document is taller than the map. */
function minimapRowHeight(height: number, lines: number): number {
  return Math.min(3, height / Math.max(1, lines))
}

export interface EditorHandle {
  /** Insert text at the current selection (replacing it), then move the caret after it. */
  insert(text: string): void
  focus(): void
}

const Editor = forwardRef<EditorHandle, Props>(function Editor({ doc, docKey, defs, dark, onChange, check }, ref) {
  const host = useRef<HTMLDivElement>(null)
  const mini = useRef<HTMLCanvasElement>(null)
  const draw = useRef<() => void>(() => {})
  const frame = useRef(0)
  const dragging = useRef(false)
  const [errors, setErrorList] = useState<EditorError[]>([])
  const view = useRef<EditorView | null>(null)
  useImperativeHandle(ref, () => ({
    insert(text: string) {
      const v = view.current
      if (!v) return
      const sel = v.state.selection.main
      v.dispatch({
        changes: { from: sel.from, to: sel.to, insert: text },
        selection: { anchor: sel.from + text.length },
        scrollIntoView: true,
      })
      v.focus()
    },
    focus() { view.current?.focus() },
  }), [])
  /** Redraws at most once per frame: typing and scrolling both funnel through here. */
  const schedule = () => {
    if (frame.current) return
    frame.current = requestAnimationFrame(() => { frame.current = 0; draw.current() })
  }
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
        EditorView.updateListener.of(u => {
          if (u.docChanged) cb.current(u.state.doc.toString())
          if (u.docChanged || u.geometryChanged) schedule()
        }),
        EditorView.theme({ "&": { height: "100%" }, ".cm-scroller": { fontFamily: "ui-monospace, monospace" } }),
      ],
    })
    v.dispatch({ effects: setDefs.of(latest.current.defs) })
    view.current = v
    draw.current = () => {
      const canvas = mini.current
      if (canvas) drawMinimap(canvas, v, latest.current.defs, latest.current.dark)
    }
    schedule()
    const onScroll = () => schedule()
    v.scrollDOM.addEventListener("scroll", onScroll, { passive: true })
    const resize = new ResizeObserver(schedule)
    if (mini.current) resize.observe(mini.current)
    return () => {
      if (frame.current) cancelAnimationFrame(frame.current)
      resize.disconnect()
      v.scrollDOM.removeEventListener("scroll", onScroll)
      v.destroy()
    }
  }, [])

  // swap the document when the sprite (or an external edit) changes
  useEffect(() => {
    const v = view.current
    if (v && v.state.doc.toString() !== latest.current.doc)
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: latest.current.doc } })
  }, [docKey])

  useEffect(() => {
    view.current?.dispatch({ effects: setDefs.of(defs) })
    spansByLine.clear() // variable and custom-block colours may have changed
    schedule()
  }, [defs])

  useEffect(() => {
    view.current?.dispatch({ effects: themeSlot.reconfigure(dark ? darkTheme : light) })
    schedule()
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

  // Live syntax check (debounced): the parse runs on the compiler worker, so a long file cannot stall
  // typing. It marks the offending lines and shows the first message under the editor.
  useEffect(() => {
    let live = true
    const t = setTimeout(() => {
      if (!view.current) return
      check(latest.current.doc, latest.current.defs).then(list => {
        const v = view.current
        // `null` means a newer edit replaced this check; after unmount there is no view to mark.
        if (!live || !list || !v) return
        setErrorList(list)
        v.dispatch({ effects: setErrors.of(list) })
      })
    }, 450)
    return () => { live = false; clearTimeout(t) }
  }, [doc, defs, check])

  /** Scrolls the editor so the document position under the pointer is centred (minimap drag). */
  const scrollFromPointer = (clientY: number) => {
    const v = view.current
    const canvas = mini.current
    if (!v || !canvas) return
    const box = canvas.getBoundingClientRect()
    const contentH = minimapRowHeight(box.height, v.state.doc.lines) * v.state.doc.lines
    const fraction = Math.min(1, Math.max(0, (clientY - box.top) / Math.max(1, contentH)))
    const sc = v.scrollDOM
    sc.scrollTop = Math.max(0, Math.min(sc.scrollHeight - sc.clientHeight, fraction * sc.scrollHeight - sc.clientHeight / 2))
  }

  const jumpToError = () => {
    const v = view.current
    const first = errors[0]
    if (!v || !first) return
    const line = Math.min(Math.max(1, first.line), v.state.doc.lines)
    const pos = v.state.doc.line(line).from
    v.dispatch({ selection: { anchor: pos }, scrollIntoView: true })
    v.focus()
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex min-h-0 flex-1">
        <div ref={host} className="min-h-0 min-w-0 flex-1 overflow-auto" />
        {/* A map of the whole document. It is only a scroll affordance: the text itself lives in
            the editor, so it is hidden from assistive technology and never takes focus. */}
        <div
          aria-hidden="true" title="Minimap — drag to scroll"
          className="relative hidden w-16 shrink-0 border-l border-neutral-200 bg-neutral-50 sm:block dark:border-neutral-800 dark:bg-[#14141a]"
        >
          <canvas
            ref={mini}
            className="h-full w-full cursor-pointer touch-none"
            onPointerDown={e => {
              e.preventDefault()
              e.currentTarget.setPointerCapture(e.pointerId)
              dragging.current = true
              scrollFromPointer(e.clientY)
            }}
            onPointerMove={e => { if (dragging.current) scrollFromPointer(e.clientY) }}
            onPointerUp={e => {
              dragging.current = false
              if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
            }}
            onPointerCancel={() => { dragging.current = false }}
          />
        </div>
      </div>
      <div
        role="status" aria-live="polite"
        className={`border-t px-3 py-1 text-xs ${errors.length ? "cursor-pointer border-red-300 bg-red-50 font-medium text-red-700 hover:bg-red-100" : "border-neutral-200 bg-neutral-50 text-neutral-500"}`}
        onClick={errors.length ? jumpToError : undefined}
        title={errors.length ? errors.map(e => e.message).join("\n") + "\nClick to jump to the first error" : undefined}
      >
        {errors.length
          ? errors[0].message + (errors.length > 1 ? ` (+${errors.length - 1} more)` : "")
          : "No syntax errors"}
      </div>
    </div>
  )
})

export default Editor