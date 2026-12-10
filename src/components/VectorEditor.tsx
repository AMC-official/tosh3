import { useEffect, useRef, useState } from "react"
import { dataUrlText, loadImage, svgDataUrl } from "../project/assets"
import type { Costume } from "../project/model"
import {
  bbox, cloneObj, exportSvg, flip as flipObj, groupObjs, intersects, move, render, resizeParams, restyleObj, scaleAbout, styleOf, union, vid,
  type BBox, type Pt, type Style, type VObj,
} from "../vector/model"
import { importSvg } from "../vector/importSvg"
import { Icon, type IconName } from "./Icons"
import { Cluster, ColorField, NameField, SizeField, TB, ToolGrid } from "./PaintToolbar"
import { usePaintViewport } from "../editor/use-paint-viewport"

type Tool = "select" | "hand" | "pen" | "fill" | "text" | "line" | "ellipse" | "rect" | "center"
type Drag =
  | { mode: "move"; start: Pt; origs: Map<string, VObj>; moved?: boolean }
  | { mode: "resize"; handle: string; origs: Map<string, VObj>; box: BBox; moved?: boolean }
  | { mode: "rotate"; center: Pt; startAngle: number; origs: Map<string, VObj>; moved?: boolean }
  | { mode: "draw"; start: Pt }
  | { mode: "marquee"; start: Pt; base: string[] }
interface Props { costume: Costume; onSave(c: Costume): void; onRename(name: string): void }

const TOOLS: { id: Tool; icon: IconName; label: string }[] = [
  { id: "select", icon: "cursor", label: "Select (click, shift-click, drag a box)" },
  { id: "hand", icon: "hand", label: "Hand: drag to look around" },
  { id: "pen", icon: "brush", label: "Pen" },
  { id: "fill", icon: "bucket", label: "Fill (click a shape)" },
  { id: "text", icon: "text", label: "Text" },
  { id: "line", icon: "line", label: "Line" },
  { id: "ellipse", icon: "ellipse", label: "Ellipse" },
  { id: "rect", icon: "rect", label: "Rectangle" },
  { id: "center", icon: "crosshair", label: "Set rotation center" },
]
const CW = 480, CH = 360 // paint area in stage units
const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const
const CURSOR: Record<string, string> = { nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize", n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize" }
const MAX_HISTORY = 60

const handlePos = (b: BBox, h: string): Pt => ({
  x: h.includes("w") ? b.x : h.includes("e") ? b.x + b.w : b.x + b.w / 2,
  y: h.includes("n") ? b.y : h.includes("s") ? b.y + b.h : b.y + b.h / 2,
})

// shared between costumes, so you can copy in one and paste into another
let clipboard: VObj[] = []
let pasteCount = 0

/** Vector paint editor: shapes stay editable objects; the costume is saved as a cropped SVG. */
export default function VectorEditor({ costume, onSave, onRename }: Props) {
  const [objs, setObjs] = useState<VObj[]>([])
  const [defs, setDefs] = useState("")
  const [sel, setSel] = useState<string[]>([])
  const [draft, setDraft] = useState<VObj | null>(null)
  const [marquee, setMarquee] = useState<{ a: Pt; b: Pt } | null>(null)
  const [tool, setTool] = useState<Tool>("select")
  const [fill, setFill] = useState("#e5484d")
  const [fillA, setFillA] = useState(1)
  const [outline, setOutline] = useState("#1f2937")
  const [outlineA, setOutlineA] = useState(1)
  const [size, setSize] = useState(4)
  const [zoom, setZoom] = useState(() => (typeof window !== "undefined" && window.innerWidth < 640 ? 0.7 : 1.5))
  const [center, setCenter] = useState<Pt>({ x: CW / 2, y: CH / 2 })
  const [loading, setLoading] = useState(true)
  const [note, setNote] = useState("")
  const svg = useRef<SVGSVGElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const gesture = useRef(false)
  const { zoomTo } = usePaintViewport({ scroller, zoom, setZoom, min: 0.5, max: 4, gesture, pan: tool === "hand" })
  const drag = useRef<Drag | null>(null)
  const hist = useRef<VObj[][]>([[]])
  const hi = useRef(0)
  const [, bump] = useState(0)

  const objsRef = useRef(objs); objsRef.current = objs
  const defsRef = useRef(defs); defsRef.current = defs
  const centerRef = useRef(center); centerRef.current = center

  // Start with the artwork in the middle of the visible paint area (phones see a smaller window).
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const center = () => {
      el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
      el.scrollTop = (el.scrollHeight - el.clientHeight) / 2
    }
    center()
    const ro = new ResizeObserver(center)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // ---- load: import the costume's SVG as editable objects
  useEffect(() => {
    let dead = false
    dataUrlText(costume.dataUrl)
      .then(text => {
        if (dead) return
        const r = importSvg(text, costume.cx, costume.cy, CW, CH)
        if (!r) setNote("Couldn't read this SVG; starting with an empty canvas.")
        const list = r?.objs ?? []
        hist.current = [list]; hi.current = 0
        setObjs(list); setDefs(r?.defs ?? ""); setLoading(false)
      })
      .catch(() => { setNote("Couldn't read this SVG."); setLoading(false) })
    return () => { dead = true }
  }, [])

  // ---- history + saving
  const save = (list: VObj[], c: Pt = centerRef.current) => {
    const e = exportSvg(list, defsRef.current, c)
    onSave({ ...costume, format: "svg", dataUrl: svgDataUrl(e.svg), cx: e.cx, cy: e.cy, res: 1 })
  }
  const commit = (list: VObj[]) => {
    hist.current = hist.current.slice(0, hi.current + 1)
    hist.current.push(list)
    if (hist.current.length > MAX_HISTORY) hist.current.shift()
    hi.current = hist.current.length - 1
    setObjs(list); save(list); bump(n => n + 1)
  }
  const jump = (to: number) => {
    if (to < 0 || to >= hist.current.length) return
    hi.current = to
    const l = hist.current[to]
    setObjs(l); setSel([]); save(l); bump(n => n + 1)
  }

  // ---- selection and styling
  const selected = objs.filter(o => sel.includes(o.id))
  const selBox = union(selected.map(bbox))

  /** Select objects and show the first one's colors in the toolbar. */
  const select = (ids: string[], list: VObj[] = objs) => {
    setSel(ids)
    const first = list.find(o => ids.includes(o.id))
    const st = first && styleOf(first)
    if (st) {
      setFill(st.fill); setFillA(st.fo ?? 1)
      setOutline(st.stroke); setOutlineA(st.so ?? 1)
      if (st.sw > 0) setSize(st.sw)
    }
  }
  const newStyle = (): Style => ({ fill, stroke: outline, sw: size, fo: fillA, so: outlineA })
  const restyleSelection = (patch: Partial<Style>) => {
    if (!sel.length) return
    commit(objs.map(o => (sel.includes(o.id) ? restyleObj(o, patch) : o)))
  }
  const onFill = (c: string, a: number) => { setFill(c); setFillA(a); restyleSelection({ fill: c, fo: a }) }
  const onOutline = (c: string, a: number) => { setOutline(c); setOutlineA(a); restyleSelection({ stroke: c, so: a }) }
  const onSize = (v: number) => { setSize(v); restyleSelection({ sw: v }) }

  // ---- helpers
  const pt = (e: React.PointerEvent): Pt => {
    const r = svg.current!.getBoundingClientRect()
    return { x: ((e.clientX - r.left) * CW) / r.width, y: ((e.clientY - r.top) * CH) / r.height }
  }
  const hit = (p: Pt): VObj | null => {
    const pad = 5 / zoom
    for (let i = objs.length - 1; i >= 0; i--) {
      const b = bbox(objs[i])
      if (p.x >= b.x - pad && p.x <= b.x + b.w + pad && p.y >= b.y - pad && p.y <= b.y + b.h + pad) return objs[i]
    }
    return null
  }
  const origsOf = (ids: string[]) => new Map(objs.filter(o => ids.includes(o.id)).map(o => [o.id, o] as const))

  // ---- pointer
  const down = (e: React.PointerEvent) => {
    if (gesture.current || tool === "hand") return
    const p = pt(e)
    if (tool === "center") { setCenter(p); save(objs, p); return }
    if (tool === "text") {
      const t = window.prompt("Text to add:")
      if (t) {
        const o: VObj = { id: vid(), kind: "text", x: p.x, y: p.y, size: size * 4 + 12, text: t, st: { fill: fill === "none" ? outline : fill, stroke: "none", sw: 0, fo: fillA } }
        commit([...objs, o]); setSel([o.id]); setTool("select")
      }
      return
    }
    if (tool === "fill") {
      const o = hit(p)
      if (o) commit(objs.map(x => (x.id === o.id ? restyleObj(o, { fill, fo: fillA, stroke: outline, so: outlineA, sw: size }) : x)))
      return
    }
    svg.current!.setPointerCapture(e.pointerId)
    if (tool === "select") {
      const margin = 7 / zoom
      if (selBox) {
        for (const h of HANDLES) {
          const hp = handlePos(selBox, h)
          if (Math.abs(p.x - hp.x) <= margin && Math.abs(p.y - hp.y) <= margin) {
            drag.current = { mode: "resize", handle: h, origs: origsOf(sel), box: selBox }
            return
          }
        }
        // rotation handle: above the top edge of the selection
        const rc = { x: selBox.x + selBox.w / 2, y: selBox.y - 20 / zoom }
        if (Math.abs(p.x - rc.x) <= margin * 1.4 && Math.abs(p.y - rc.y) <= margin * 1.4) {
          const c = { x: selBox.x + selBox.w / 2, y: selBox.y + selBox.h / 2 }
          drag.current = { mode: "rotate", center: c, startAngle: Math.atan2(p.y - c.y, p.x - c.x), origs: origsOf(sel) }
          return
        }
      }
      const o = hit(p)
      if (o) {
        let ids = sel
        if (e.shiftKey) ids = sel.includes(o.id) ? sel.filter(i => i !== o.id) : [...sel, o.id]
        else if (!sel.includes(o.id)) ids = [o.id]
        select(ids)
        drag.current = ids.includes(o.id) ? { mode: "move", start: p, origs: origsOf(ids) } : null
      } else {
        const base = e.shiftKey ? sel : []
        if (!e.shiftKey) setSel([])
        drag.current = { mode: "marquee", start: p, base }
        setMarquee({ a: p, b: p })
      }
      return
    }
    setSel([])
    drag.current = { mode: "draw", start: p }
    const st = newStyle()
    if (tool === "pen") setDraft({ id: vid(), kind: "path", pts: [[p.x, p.y]], st: { ...st, fill: "none" } })
    if (tool === "line") setDraft({ id: vid(), kind: "line", x1: p.x, y1: p.y, x2: p.x, y2: p.y, st: { ...st, fill: "none" } })
    if (tool === "rect") setDraft({ id: vid(), kind: "rect", x: p.x, y: p.y, w: 0, h: 0, st })
    if (tool === "ellipse") setDraft({ id: vid(), kind: "ellipse", cx: p.x, cy: p.y, rx: 0, ry: 0, st })
  }

  const moveEv = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || gesture.current) return
    const p = pt(e)
    if (d.mode === "move") {
      d.moved = true
      setObjs(list => list.map(o => (d.origs.has(o.id) ? move(d.origs.get(o.id)!, p.x - d.start.x, p.y - d.start.y) : o)))
    } else if (d.mode === "resize") {
      d.moved = true
      const { ax, ay, sx, sy } = resizeParams(d.box, d.handle, p)
      setObjs(list => list.map(o => (d.origs.has(o.id) ? scaleAbout(d.origs.get(o.id)!, ax, ay, sx, sy) : o)))
    } else if (d.mode === "rotate") {
      d.moved = true
      const ang = Math.atan2(p.y - d.center.y, p.x - d.center.x)
      const delta = ang - d.startAngle
      setObjs(list => list.map(o => {
        if (!d.origs.has(o.id)) return o
        const orig = d.origs.get(o.id)!
        return { ...orig, rot: (orig.rot ?? 0) + delta } as VObj
      }))
    } else if (d.mode === "marquee") {
      setMarquee({ a: d.start, b: p })
      const r: BBox = { x: Math.min(d.start.x, p.x), y: Math.min(d.start.y, p.y), w: Math.abs(p.x - d.start.x), h: Math.abs(p.y - d.start.y) }
      const hits = objsRef.current.filter(o => intersects(bbox(o), r)).map(o => o.id)
      setSel([...new Set([...d.base, ...hits])])
    } else {
      setDraft(cur => {
        if (!cur) return cur
        const s = d.start
        if (cur.kind === "path") {
          const last = cur.pts[cur.pts.length - 1]
          return Math.hypot(p.x - last[0], p.y - last[1]) < 1.5 / zoom ? cur : { ...cur, pts: [...cur.pts, [p.x, p.y]] }
        }
        if (cur.kind === "line") return { ...cur, x2: p.x, y2: p.y }
        if (cur.kind === "rect") return { ...cur, x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) }
        if (cur.kind === "ellipse") return { ...cur, cx: (s.x + p.x) / 2, cy: (s.y + p.y) / 2, rx: Math.abs(p.x - s.x) / 2, ry: Math.abs(p.y - s.y) / 2 }
        return cur
      })
    }
  }

  const up = () => {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (d.mode === "draw") {
      const o = draft
      setDraft(null)
      if (!o) return
      const b = bbox(o)
      if (o.kind === "path" || Math.max(b.w, b.h) > 2) { commit([...objsRef.current, o]); setSel([o.id]) }
    } else if (d.mode === "marquee") {
      setMarquee(null)
    } else if (d.moved) {
      commit(objsRef.current) // finish a move / resize as one history step
    }
  }

  // ---- actions
  const del = () => { if (sel.length) { commit(objs.filter(o => !sel.includes(o.id))); setSel([]) } }
  const copy = () => { clipboard = selected.map(cloneObj); pasteCount = 0 }
  const paste = () => {
    if (!clipboard.length) return
    pasteCount++
    const copies = clipboard.map(o => move(cloneObj(o), 12 * pasteCount, 12 * pasteCount))
    commit([...objs, ...copies]); setSel(copies.map(c => c.id))
  }
  const duplicate = () => { copy(); paste() }
  const doGroup = () => {
    if (selected.length < 2) return
    const at = Math.max(...selected.map(o => objs.indexOf(o)))
    const g = groupObjs(selected)
    const rest = objs.filter(o => !sel.includes(o.id))
    rest.splice(objs.slice(0, at).filter(o => !sel.includes(o.id)).length, 0, g)
    commit(rest); setSel([g.id])
  }
  const doUngroup = () => {
    if (!selected.some(o => o.kind === "group")) return
    const next: VObj[] = [], ids: string[] = []
    for (const o of objs) {
      if (sel.includes(o.id) && o.kind === "group") { next.push(...o.items); ids.push(...o.items.map(i => i.id)) }
      else { next.push(o); if (sel.includes(o.id)) ids.push(o.id) }
    }
    commit(next); setSel(ids)
  }
  const reorder = (how: "front" | "back" | "forward" | "backward") => {
    if (!sel.length) return
    const isSel = (o: VObj) => sel.includes(o.id)
    let next = [...objs]
    if (how === "front") next = [...objs.filter(o => !isSel(o)), ...objs.filter(isSel)]
    else if (how === "back") next = [...objs.filter(isSel), ...objs.filter(o => !isSel(o))]
    else if (how === "forward") { for (let i = next.length - 2; i >= 0; i--) if (isSel(next[i]) && !isSel(next[i + 1])) [next[i], next[i + 1]] = [next[i + 1], next[i]] }
    else { for (let i = 1; i < next.length; i++) if (isSel(next[i]) && !isSel(next[i - 1])) [next[i], next[i - 1]] = [next[i - 1], next[i]] }
    commit(next)
  }
  const flip = (horizontal: boolean) => {
    const targets = sel.length ? selected : objs
    const box = union(targets.map(bbox))
    if (!box) return
    const c = horizontal ? box.x + box.w / 2 : box.y + box.h / 2
    const ids = new Set(targets.map(o => o.id))
    commit(objs.map(o => (ids.has(o.id) ? flipObj(o, horizontal, c) : o)))
  }
  const toBitmap = async () => {
    const e = exportSvg(objs, defs, center)
    const RES = 2
    const cvs = document.createElement("canvas")
    cvs.width = Math.max(2, Math.round(e.w * RES)); cvs.height = Math.max(2, Math.round(e.h * RES))
    try {
      const img = await loadImage(svgDataUrl(e.svg))
      cvs.getContext("2d")!.drawImage(img, 0, 0, cvs.width, cvs.height)
    } catch { setNote("Couldn't render this drawing to a bitmap."); return }
    onSave({ ...costume, format: "png", dataUrl: cvs.toDataURL("image/png"), cx: e.cx * RES, cy: e.cy * RES, res: RES })
  }

  const key = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest("input, textarea, select")) return
    const mod = e.ctrlKey || e.metaKey
    const k = e.key.toLowerCase()
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); del() }
    else if (e.key === "Escape") setSel([])
    else if (mod && k === "z") { e.preventDefault(); jump(hi.current + (e.shiftKey ? 1 : -1)) }
    else if (mod && k === "y") { e.preventDefault(); jump(hi.current + 1) }
    else if (mod && k === "a") { e.preventDefault(); select(objs.map(o => o.id)) }
    else if (mod && k === "c") { e.preventDefault(); copy() }
    else if (mod && k === "x") { e.preventDefault(); copy(); del() }
    else if (mod && k === "v") { e.preventDefault(); paste() }
    else if (mod && k === "d") { e.preventDefault(); duplicate() }
    else if (mod && k === "g") { e.preventDefault(); e.shiftKey ? doUngroup() : doGroup() }
    else if (selected.length && e.key.startsWith("Arrow")) {
      e.preventDefault()
      const s = e.shiftKey ? 10 : 1
      const dx = e.key === "ArrowLeft" ? -s : e.key === "ArrowRight" ? s : 0
      const dy = e.key === "ArrowUp" ? -s : e.key === "ArrowDown" ? s : 0
      commit(objs.map(o => (sel.includes(o.id) ? move(o, dx, dy) : o)))
    }
  }

  const px = 1 / zoom // one screen pixel, in canvas units
  const none = !sel.length
  const hasGroup = selected.some(o => o.kind === "group")

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-neutral-200 bg-surface shadow-sm" tabIndex={0} onKeyDown={key}>
      {/* toolbar, two rows like Scratch (scrollable rows on phones) */}
      <div className="space-y-1.5 border-b border-neutral-200 bg-neutral-50 px-2 py-1.5 sm:space-y-2 sm:px-3 sm:py-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:items-end sm:gap-x-3 sm:gap-y-1 sm:overflow-visible sm:pb-0">
          <NameField value={costume.name} onChange={onRename} />
          <Cluster>
            <TB icon="undo" label="Undo" disabled={hi.current <= 0} onClick={() => jump(hi.current - 1)} title="Undo (Ctrl+Z)" />
            <TB icon="redo" label="Redo" disabled={hi.current >= hist.current.length - 1} onClick={() => jump(hi.current + 1)} title="Redo (Ctrl+Y)" />
          </Cluster>
          <Cluster>
            <TB icon="group" label="Group" disabled={selected.length < 2} onClick={doGroup} title="Group (Ctrl+G)" />
            <TB icon="ungroup" label="Ungroup" disabled={!hasGroup} onClick={doUngroup} title="Ungroup (Ctrl+Shift+G)" />
          </Cluster>
          <Cluster>
            <TB icon="up" label="Forward" disabled={none} onClick={() => reorder("forward")} />
            <TB icon="down" label="Backward" disabled={none} onClick={() => reorder("backward")} />
          </Cluster>
          <Cluster>
            <TB icon="front" label="Front" disabled={none} onClick={() => reorder("front")} />
            <TB icon="back" label="Back" disabled={none} onClick={() => reorder("back")} />
          </Cluster>
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:items-end sm:gap-x-3 sm:gap-y-1 sm:overflow-visible sm:pb-0">
          <ColorField label="Fill" color={fill} alpha={fillA} onChange={onFill} />
          <ColorField label="Outline" color={outline} alpha={outlineA} onChange={onOutline} />
          <SizeField value={size} onChange={onSize} label="Width" />
          <Cluster>
            <TB icon="copy" label="Copy" disabled={none} onClick={copy} title="Copy (Ctrl+C)" />
            <TB icon="paste" label="Paste" disabled={!clipboard.length} onClick={paste} title="Paste (Ctrl+V)" />
          </Cluster>
          <Cluster><TB icon="trash" label="Delete" disabled={none} onClick={del} title="Delete (Del)" /></Cluster>
          <Cluster>
            <TB icon="flipH" label="Flip Horizontal" onClick={() => flip(true)} title={sel.length ? "Flip selection" : "Flip everything"} />
            <TB icon="flipV" label="Flip Vertical" onClick={() => flip(false)} title={sel.length ? "Flip selection" : "Flip everything"} />
          </Cluster>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <ToolGrid tools={TOOLS} tool={tool} setTool={t => setTool(t as Tool)} />

        <div className="relative min-h-0 min-w-0 flex-1 bg-zinc-700">
          <div ref={scroller} className="absolute inset-0 touch-pan-x touch-pan-y overflow-auto overscroll-contain p-3 pb-16 sm:p-6 sm:pb-16">
            <div
              className="relative mx-auto w-fit shadow-2xl"
              style={{ width: CW * zoom, height: CH * zoom, backgroundColor: "#fff", backgroundImage: "repeating-conic-gradient(#e5e7eb 0% 25%, #fff 0% 50%)", backgroundSize: "16px 16px", touchAction: "none" }}
            >
              <svg
                ref={svg} width={CW * zoom} height={CH * zoom} viewBox={`0 0 ${CW} ${CH}`}
                onPointerDown={down} onPointerMove={moveEv} onPointerUp={up} onPointerCancel={up}
                style={{ display: "block", touchAction: "none", cursor: tool === "hand" ? "grab" : tool === "select" ? "default" : tool === "text" ? "text" : "crosshair" }}
              >
                <g dangerouslySetInnerHTML={{ __html: defs + objs.map(render).join("") + (draft ? render(draft) : "") }} />
                {/* the box stays visible after a draw, so a new shape looks selected */}
                {(tool === "select" || sel.length > 0) && (
                  <g pointerEvents="none">
                    {selected.length > 1 && selected.map(o => {
                      const b = bbox(o)
                      return <rect key={o.id} x={b.x} y={b.y} width={b.w} height={b.h} fill="none" stroke="#7c3aed" strokeOpacity={0.5} strokeWidth={1 * px} />
                    })}
                    {selBox && <rect x={selBox.x} y={selBox.y} width={selBox.w} height={selBox.h} fill="none" stroke="#7c3aed" strokeWidth={1.5 * px} strokeDasharray={`${4 * px} ${3 * px}`} />}
                    {selBox && HANDLES.map(h => {
                      const hp = handlePos(selBox, h)
                      const s = 8 * px
                      return <rect key={h} x={hp.x - s / 2} y={hp.y - s / 2} width={s} height={s} fill="#fff" stroke="#7c3aed" strokeWidth={1.5 * px} style={{ cursor: CURSOR[h] }} />
                    })}
                    {selBox && (
                      <g pointerEvents={tool === "select" ? "auto" : "none"}>
                        <line x1={selBox.x + selBox.w / 2} y1={selBox.y} x2={selBox.x + selBox.w / 2} y2={selBox.y - 20 / zoom} stroke="#7c3aed" strokeWidth={1.5 * px} />
                        <circle cx={selBox.x + selBox.w / 2} cy={selBox.y - 20 / zoom} r={6 * px} fill="#fff" stroke="#7c3aed" strokeWidth={1.5 * px} style={{ cursor: "grab" }} />
                      </g>
                    )}
                    {marquee && (
                      <rect
                        x={Math.min(marquee.a.x, marquee.b.x)} y={Math.min(marquee.a.y, marquee.b.y)}
                        width={Math.abs(marquee.b.x - marquee.a.x)} height={Math.abs(marquee.b.y - marquee.a.y)}
                        fill="rgba(124,58,237,.12)" stroke="#7c3aed" strokeWidth={1 * px} strokeDasharray={`${3 * px} ${3 * px}`}
                      />
                    )}
                  </g>
                )}
                <g pointerEvents="none" stroke="#7c3aed" strokeWidth={2 * px} fill="none">
                  <circle cx={center.x} cy={center.y} r={7 * px} fill="rgba(255,255,255,.4)" />
                  <path d={`M${center.x} ${center.y - 10 * px}V${center.y + 10 * px}M${center.x - 10 * px} ${center.y}H${center.x + 10 * px}`} />
                </g>
              </svg>
              {loading && <div className="absolute inset-0 flex items-center justify-center bg-surface/70 text-sm text-neutral-600">Loading…</div>}
            </div>
            {note && <p className="mx-auto mt-3 max-w-md text-center text-xs text-zinc-300">{note}</p>}
          </div>

          {/* bottom bar, like Scratch: convert on the left, zoom on the right */}
          <button
            onClick={toBitmap}
            className="absolute bottom-2 left-2 flex items-center gap-1.5 rounded-lg bg-violet-600 px-2 py-1.5 text-xs font-semibold text-white shadow-lg hover:bg-violet-700 sm:bottom-3 sm:left-3 sm:gap-2 sm:px-3 sm:py-2 sm:text-sm"
          ><Icon name="bitmap" className="h-4 w-4 shrink-0" /> Convert to Bitmap</button>
          <div className="absolute bottom-2 right-2 flex items-center gap-1 rounded-lg bg-zinc-800/90 px-1 py-1 text-xs text-zinc-200 shadow-lg sm:bottom-3 sm:right-4">
            <button className="rounded p-1.5 hover:bg-zinc-700" onClick={() => zoomTo(zoom - 0.25)} title="Zoom out"><Icon name="zoomOut" className="h-4 w-4" /></button>
            <span className="w-10 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
            <button className="rounded p-1.5 hover:bg-zinc-700" onClick={() => zoomTo(zoom + 0.25)} title="Zoom in"><Icon name="zoomIn" className="h-4 w-4" /></button>
          </div>
        </div>
      </div>
    </div>
  )
}
