import { useEffect, useRef, useState } from "react"
import { loadImage, svgDataUrl } from "../project/assets"
import type { Costume } from "../project/model"
import { parseHex, rgba, toHex } from "../vector/color"
import { Icon, type IconName } from "./Icons"
import { Cluster, ColorField, NameField, SizeField, TB, ToolGrid } from "./PaintToolbar"
import { usePaintViewport } from "../editor/use-paint-viewport"

type Tool = "select" | "hand" | "brush" | "eraser" | "fill" | "text" | "line" | "ellipse" | "rect" | "picker" | "center"
interface Props { costume: Costume; onSave(c: Costume): void; onRename(name: string): void }

const TOOLS: { id: Tool; icon: IconName; label: string }[] = [
  { id: "select", icon: "move", label: "Move the whole drawing" },
  { id: "hand", icon: "hand", label: "Hand: drag to look around" },
  { id: "brush", icon: "brush", label: "Brush" },
  { id: "eraser", icon: "eraser", label: "Eraser" },
  { id: "fill", icon: "bucket", label: "Fill" },
  { id: "text", icon: "text", label: "Text" },
  { id: "line", icon: "line", label: "Line" },
  { id: "ellipse", icon: "ellipse", label: "Circle" },
  { id: "rect", icon: "rect", label: "Rectangle" },
  { id: "picker", icon: "picker", label: "Color picker (Alt = the other color)" },
  { id: "center", icon: "crosshair", label: "Set rotation center" },
]

// Like Scratch: the paint area is stage-sized at 2x resolution; the saved costume is trimmed to its artwork.
const W = 960, H = 720, RES = 2
const MAX_UNDO = 15

/** Crop the canvas to its non-transparent pixels; the rotation centre is returned relative to the crop. */
function trimmed(cv: HTMLCanvasElement, center: { x: number; y: number }) {
  const { data } = cv.getContext("2d")!.getImageData(0, 0, W, H)
  let x0 = W, y0 = H, x1 = -1, y1 = -1
  for (let y = 0; y < H; y++) {
    const row = y * W * 4
    for (let x = 0; x < W; x++) {
      if (data[row + x * 4 + 3]) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
    }
  }
  if (x1 < 0) {
    const c = document.createElement("canvas")
    c.width = 2; c.height = 2
    return { dataUrl: c.toDataURL("image/png"), w: 2, h: 2, cx: 1, cy: 1 }
  }
  const w = x1 - x0 + 1, h = y1 - y0 + 1
  const out = document.createElement("canvas")
  out.width = w; out.height = h
  out.getContext("2d")!.drawImage(cv, x0, y0, w, h, 0, 0, w, h)
  return { dataUrl: out.toDataURL("image/png"), w, h, cx: center.x - x0, cy: center.y - y0 }
}

type Drag = { x: number; y: number; snap: ImageData; tmp?: HTMLCanvasElement; pts?: [number, number][] }

/** Bitmap paint editor. Every finished stroke is saved to the costume as a (trimmed) PNG. */
export default function BitmapEditor({ costume, onSave, onRename }: Props) {
  const cv = useRef<HTMLCanvasElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const [tool, setTool] = useState<Tool>("brush")
  const [fill, setFill] = useState("#e5484d")
  const [fillA, setFillA] = useState(1)
  const [outline, setOutline] = useState("#1f2937")
  const [outlineA, setOutlineA] = useState(1)
  const [size, setSize] = useState(6)
  const [zoom, setZoom] = useState(() => (typeof window !== "undefined" && window.innerWidth < 640 ? 0.38 : 0.6)) // CSS px per canvas px
  const gesture = useRef(false)
  const { zoomTo } = usePaintViewport({ scroller, zoom, setZoom, min: 0.25, max: 2, gesture, pan: tool === "hand" })
  const [center, setCenter] = useState({ x: W / 2, y: H / 2 })
  const centerRef = useRef(center)
  centerRef.current = center
  const undo = useRef<ImageData[]>([])
  const redo = useRef<ImageData[]>([])
  const [, bump] = useState(0)
  const drag = useRef<Drag | null>(null)
  // bounds of the shape just drawn, so it looks selected until the next gesture
  const [mark, setMark] = useState<{ x: number; y: number; w: number; h: number } | null>(null)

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

  // Load once (the parent remounts us when another costume is selected). The rotation centre goes to the canvas centre.
  useEffect(() => {
    let dead = false
    const ctx = cv.current!.getContext("2d")!
    ctx.clearRect(0, 0, W, H)
    loadImage(costume.dataUrl).then(img => {
      if (dead) return
      const k = RES / (costume.res || 1)
      ctx.drawImage(img, W / 2 - costume.cx * k, H / 2 - costume.cy * k, img.naturalWidth * k, img.naturalHeight * k)
    }).catch(() => {})
    return () => { dead = true }
  }, [])

  const ctx2d = () => cv.current!.getContext("2d")!
  const pos = (e: React.PointerEvent) => {
    const r = cv.current!.getBoundingClientRect()
    return { x: ((e.clientX - r.left) * W) / r.width, y: ((e.clientY - r.top) * H) / r.height }
  }
  const commit = (c = centerRef.current) => {
    const t = trimmed(cv.current!, c)
    onSave({ ...costume, format: "png", dataUrl: t.dataUrl, cx: t.cx, cy: t.cy, res: RES })
  }
  const pushUndo = () => {
    undo.current.push(ctx2d().getImageData(0, 0, W, H))
    if (undo.current.length > MAX_UNDO) undo.current.shift()
    redo.current = []
    bump(n => n + 1)
  }
  const doUndo = () => {
    const prev = undo.current.pop()
    if (!prev) return
    redo.current.push(ctx2d().getImageData(0, 0, W, H))
    ctx2d().putImageData(prev, 0, 0); commit(); bump(n => n + 1)
  }
  const doRedo = () => {
    const next = redo.current.pop()
    if (!next) return
    undo.current.push(ctx2d().getImageData(0, 0, W, H))
    ctx2d().putImageData(next, 0, 0); commit(); bump(n => n + 1)
  }

  const flip = (horizontal: boolean) => {
    pushUndo()
    const ctx = ctx2d()
    const tmp = document.createElement("canvas")
    tmp.width = W; tmp.height = H
    tmp.getContext("2d")!.drawImage(cv.current!, 0, 0)
    ctx.clearRect(0, 0, W, H)
    ctx.save()
    ctx.translate(horizontal ? W : 0, horizontal ? 0 : H)
    ctx.scale(horizontal ? -1 : 1, horizontal ? 1 : -1)
    ctx.drawImage(tmp, 0, 0)
    ctx.restore()
    const c = horizontal ? { x: W - center.x, y: center.y } : { x: center.x, y: H - center.y }
    setCenter(c); commit(c)
  }
  const clear = () => { pushUndo(); ctx2d().clearRect(0, 0, W, H); commit() }

  const floodFill = (sx: number, sy: number) => {
    const ctx = ctx2d()
    const img = ctx.getImageData(0, 0, W, H)
    const d = img.data
    const rgb = fill === "none" ? [0, 0, 0] : (parseHex(fill) ?? [0, 0, 0])
    const [nr, ng, nb] = rgb
    const na = fill === "none" ? 0 : Math.round(fillA * 255)
    const at = (x: number, y: number) => (y * W + x) * 4
    const s = at(sx, sy)
    const tr = d[s], tg = d[s + 1], tb = d[s + 2], ta = d[s + 3]
    if (tr === nr && tg === ng && tb === nb && ta === na) return
    const tol = 40
    const same = (i: number) => Math.abs(d[i] - tr) <= tol && Math.abs(d[i + 1] - tg) <= tol && Math.abs(d[i + 2] - tb) <= tol && Math.abs(d[i + 3] - ta) <= tol
    const seen = new Uint8Array(W * H)
    const stack = [sx, sy]
    while (stack.length) {
      const y = stack.pop()!, x = stack.pop()!
      if (x < 0 || y < 0 || x >= W || y >= H || seen[y * W + x]) continue
      seen[y * W + x] = 1
      const i = at(x, y)
      if (!same(i)) continue
      d[i] = nr; d[i + 1] = ng; d[i + 2] = nb; d[i + 3] = na
      stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1)
    }
    ctx.putImageData(img, 0, 0)
  }

  const strokeStyle = (ctx: CanvasRenderingContext2D) => {
    ctx.lineWidth = size * RES; ctx.lineCap = "round"; ctx.lineJoin = "round"
    ctx.strokeStyle = outline === "none" ? rgba(fill === "none" ? "#000000" : fill, fillA) : rgba(outline, outlineA)
    ctx.fillStyle = rgba(fill, fillA)
    ctx.globalCompositeOperation = tool === "eraser" ? "destination-out" : "source-over"
  }

  const down = (e: React.PointerEvent) => {
    if (gesture.current || tool === "hand") return
    setMark(null)
    const p = pos(e)
    const ctx = ctx2d()
    const x = Math.floor(Math.min(W - 1, Math.max(0, p.x))), y = Math.floor(Math.min(H - 1, Math.max(0, p.y)))
    if (tool === "picker") {
      const px = ctx.getImageData(x, y, 1, 1).data
      if (px[3]) {
        const hex = toHex(px[0], px[1], px[2]), a = px[3] / 255
        if (e.altKey) { setFill(hex); setFillA(a) } else { setOutline(hex); setOutlineA(a) }
      }
      return
    }
    if (tool === "center") { const c = { x: p.x, y: p.y }; setCenter(c); commit(c); return }
    if (tool === "text") {
      const t = window.prompt("Text to add:")
      if (t) {
        pushUndo()
        ctx.font = `${(size * 3 + 12) * RES}px system-ui, sans-serif`
        ctx.fillStyle = rgba(fill === "none" ? outline : fill, fillA); ctx.textBaseline = "middle"
        ctx.fillText(t, p.x, p.y); commit()
      }
      return
    }
    cv.current!.setPointerCapture(e.pointerId)
    pushUndo()
    if (tool === "fill") { floodFill(x, y); commit(); return }
    const snap = ctx.getImageData(0, 0, W, H)
    let tmp: HTMLCanvasElement | undefined
    if (tool === "select") {
      tmp = document.createElement("canvas"); tmp.width = W; tmp.height = H
      tmp.getContext("2d")!.drawImage(cv.current!, 0, 0)
    }
    drag.current = { ...p, snap, tmp, pts: [[p.x, p.y]] }
    if (tool === "brush" || tool === "eraser") {
      strokeStyle(ctx); ctx.beginPath(); ctx.moveTo(p.x, p.y)
      // a touch starts a stroke without a dot, so starting a pinch doesn't leave a mark
      if (e.pointerType !== "touch") { ctx.lineTo(p.x + 0.01, p.y); ctx.stroke() }
    }
  }

  const moveEv = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || gesture.current) return
    const ctx = ctx2d()
    const p = pos(e)
    if (tool === "brush" || tool === "eraser") {
      if (tool === "brush" && outlineA < 1 && d.pts) {
        // semi-transparent: re-stroke the whole path from the snapshot, or the overlap would darken at every mouse move
        d.pts.push([p.x, p.y])
        ctx.putImageData(d.snap, 0, 0)
        strokeStyle(ctx)
        ctx.beginPath(); ctx.moveTo(d.pts[0][0], d.pts[0][1])
        for (const q of d.pts) ctx.lineTo(q[0], q[1])
        ctx.stroke()
      } else { strokeStyle(ctx); ctx.lineTo(p.x, p.y); ctx.stroke() }
      return
    }
    if (tool === "select" && d.tmp) { ctx.clearRect(0, 0, W, H); ctx.drawImage(d.tmp, p.x - d.x, p.y - d.y); return }
    ctx.putImageData(d.snap, 0, 0)
    strokeStyle(ctx)
    ctx.beginPath()
    if (tool === "line") { ctx.moveTo(d.x, d.y); ctx.lineTo(p.x, p.y); ctx.stroke(); return }
    if (tool === "rect") ctx.rect(d.x, d.y, p.x - d.x, p.y - d.y)
    if (tool === "ellipse") ctx.ellipse((d.x + p.x) / 2, (d.y + p.y) / 2, Math.abs(p.x - d.x) / 2, Math.abs(p.y - d.y) / 2, 0, 0, Math.PI * 2)
    if (fill !== "none") ctx.fill()
    if (outline !== "none") ctx.stroke()
  }

  const up = (e: React.PointerEvent) => {
    if (!drag.current) return
    if (tool === "select") {
      const p = pos(e) // the rotation center moves with the artwork
      const c = { x: center.x + p.x - drag.current.x, y: center.y + p.y - drag.current.y }
      drag.current = null; setCenter(c); commit(c); return
    }
    const d = drag.current
    drag.current = null
    ctx2d().globalCompositeOperation = "source-over"
    commit()
    if (tool === "line" || tool === "rect" || tool === "ellipse") {
      const p = pos(e)
      setMark({
        x: Math.min(d.x, p.x), y: Math.min(d.y, p.y),
        w: Math.abs(p.x - d.x), h: Math.abs(p.y - d.y),
      })
    }
  }

  const toVector = () => {
    const t = trimmed(cv.current!, centerRef.current)
    const w = t.w / RES, h = t.h / RES
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
      `<image width="${w}" height="${h}" xlink:href="${t.dataUrl}"/></svg>`
    onSave({ ...costume, format: "svg", dataUrl: svgDataUrl(svg), cx: t.cx / RES, cy: t.cy / RES, res: 1 })
  }

  const key = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest("input, textarea, select")) return
    if (!(e.ctrlKey || e.metaKey)) return
    if (e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? doRedo() : doUndo() }
    if (e.key.toLowerCase() === "y") { e.preventDefault(); doRedo() }
  }

  const px = 1 / zoom
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-neutral-200 bg-surface shadow-sm" tabIndex={0} onKeyDown={key}>
      <div className="space-y-1.5 border-b border-neutral-200 bg-neutral-50 px-2 py-1.5 sm:space-y-2 sm:px-3 sm:py-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:items-end sm:gap-x-3 sm:gap-y-1 sm:overflow-visible sm:pb-0">
          <NameField value={costume.name} onChange={onRename} />
          <Cluster>
            <TB icon="undo" label="Undo" disabled={!undo.current.length} onClick={doUndo} title="Undo (Ctrl+Z)" />
            <TB icon="redo" label="Redo" disabled={!redo.current.length} onClick={doRedo} title="Redo (Ctrl+Y)" />
          </Cluster>
          <Cluster>
            <TB icon="flipH" label="Flip Horizontal" onClick={() => flip(true)} />
            <TB icon="flipV" label="Flip Vertical" onClick={() => flip(false)} />
          </Cluster>
          <Cluster><TB icon="trash" label="Clear" onClick={clear} title="Clear the whole canvas" /></Cluster>
          <Cluster><TB icon="crosshair" label="Center" onClick={() => { const c = { x: W / 2, y: H / 2 }; setCenter(c); commit(c) }} title="Reset the rotation center" /></Cluster>
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:items-end sm:gap-x-3 sm:gap-y-1 sm:overflow-visible sm:pb-0">
          <ColorField label="Fill" color={fill} alpha={fillA} onChange={(c, a) => { setFill(c); setFillA(a) }} />
          <ColorField label="Outline" color={outline} alpha={outlineA} onChange={(c, a) => { setOutline(c); setOutlineA(a) }} />
          <SizeField value={size} onChange={setSize} label="Width" />
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <ToolGrid tools={TOOLS} tool={tool} setTool={t => setTool(t as Tool)} />

        <div className="relative min-h-0 min-w-0 flex-1 bg-zinc-700">
          <div ref={scroller} className="absolute inset-0 touch-pan-x touch-pan-y overflow-auto overscroll-contain p-3 pb-16 sm:p-6 sm:pb-16">
            <div className="relative mx-auto w-fit shadow-2xl" style={{ width: W * zoom, height: H * zoom, touchAction: "none" }}>
              <canvas
                ref={cv} width={W} height={H} onPointerDown={down} onPointerMove={moveEv} onPointerUp={up} onPointerCancel={up}
                style={{
                  width: "100%", height: "100%", touchAction: "none", imageRendering: zoom > 1 ? "pixelated" : "auto",
                  cursor: tool === "hand" ? "grab" : tool === "select" ? "move" : tool === "text" ? "text" : "crosshair",
                  backgroundColor: "#fff",
                  backgroundImage: "repeating-conic-gradient(#e5e7eb 0% 25%, #fff 0% 50%)", backgroundSize: "16px 16px",
                }}
              />
              <svg className="pointer-events-none absolute inset-0" width="100%" height="100%" viewBox={`0 0 ${W} ${H}`}>
                {mark && (
                  <rect
                    x={mark.x} y={mark.y} width={mark.w} height={mark.h} fill="none"
                    stroke="#7c3aed" strokeWidth={1.5 * px * 1.6} strokeDasharray={`${4 * px * 1.6} ${3 * px * 1.6}`}
                  />
                )}
                <g stroke="#7c3aed" strokeWidth={2 * px * 1.6} fill="none">
                  <circle cx={center.x} cy={center.y} r={7 * px * 1.6} fill="rgba(255,255,255,.4)" />
                  <path d={`M${center.x} ${center.y - 10 * px * 1.6}V${center.y + 10 * px * 1.6}M${center.x - 10 * px * 1.6} ${center.y}H${center.x + 10 * px * 1.6}`} />
                </g>
              </svg>
            </div>
          </div>

          <button
            onClick={toVector}
            className="absolute bottom-2 left-2 flex items-center gap-1.5 rounded-lg bg-violet-600 px-2 py-1.5 text-xs font-semibold text-white shadow-lg hover:bg-violet-700 sm:bottom-3 sm:left-3 sm:gap-2 sm:px-3 sm:py-2 sm:text-sm"
          ><Icon name="vector" className="h-4 w-4 shrink-0" /> Convert to Vector</button>
          <div className="absolute bottom-2 right-2 flex items-center gap-1 rounded-lg bg-zinc-800/90 px-1 py-1 text-xs text-zinc-200 shadow-lg sm:bottom-3 sm:right-4">
            <button className="rounded p-1.5 hover:bg-zinc-700" onClick={() => zoomTo(zoom - 0.1)} title="Zoom out"><Icon name="zoomOut" className="h-4 w-4" /></button>
            <span className="w-10 text-center tabular-nums">{Math.round(zoom * 200)}%</span>
            <button className="rounded p-1.5 hover:bg-zinc-700" onClick={() => zoomTo(zoom + 0.1)} title="Zoom in"><Icon name="zoomIn" className="h-4 w-4" /></button>
          </div>
        </div>
      </div>
    </div>
  )
}
