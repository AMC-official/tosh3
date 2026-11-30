/**
 * Vector costume model. Drawn shapes keep their geometry in canvas units (so resizing never distorts
 * stroke widths); imported artwork ("raw") keeps its SVG markup plus a scale/translate matrix.
 */
export interface Style { fill: string; stroke: string; sw: number; fo?: number; so?: number } // colours are hex or "none"; fo/so = fill/stroke opacity (0-1)
export interface BBox { x: number; y: number; w: number; h: number }
export interface Pt { x: number; y: number }

export type VObj =
  | { id: string; kind: "rect"; x: number; y: number; w: number; h: number; st: Style }
  | { id: string; kind: "ellipse"; cx: number; cy: number; rx: number; ry: number; st: Style }
  | { id: string; kind: "line"; x1: number; y1: number; x2: number; y2: number; st: Style }
  | { id: string; kind: "path"; pts: [number, number][]; st: Style }
  | { id: string; kind: "text"; x: number; y: number; size: number; text: string; st: Style }
  | { id: string; kind: "raw"; markup: string; b: BBox; a: number; d: number; e: number; f: number }
  | { id: string; kind: "group"; items: VObj[] }

let counter = 0
export const vid = () => "v" + ++counter + Math.random().toString(36).slice(2, 6)

const num = (n: number) => String(+n.toFixed(2))
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

let ctx: CanvasRenderingContext2D | null = null
function textWidth(text: string, size: number): number {
  if (typeof document === "undefined") return text.length * size * 0.55
  ctx ??= document.createElement("canvas").getContext("2d")
  if (!ctx) return text.length * size * 0.55
  ctx.font = `${size}px Helvetica, Arial, sans-serif`
  return ctx.measureText(text).width
}

export function bbox(o: VObj): BBox {
  switch (o.kind) {
    case "rect": return { x: o.x, y: o.y, w: o.w, h: o.h }
    case "ellipse": return { x: o.cx - o.rx, y: o.cy - o.ry, w: o.rx * 2, h: o.ry * 2 }
    case "line": return { x: Math.min(o.x1, o.x2), y: Math.min(o.y1, o.y2), w: Math.abs(o.x2 - o.x1), h: Math.abs(o.y2 - o.y1) }
    case "path": {
      const xs = o.pts.map(p => p[0]), ys = o.pts.map(p => p[1])
      const x = Math.min(...xs), y = Math.min(...ys)
      return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
    }
    case "text": return { x: o.x, y: o.y - o.size * 0.85, w: textWidth(o.text, o.size), h: o.size * 1.2 }
    case "group": return union(o.items.map(bbox)) ?? { x: 0, y: 0, w: 0, h: 0 }
    case "raw": {
      const x0 = o.a * o.b.x + o.e, x1 = o.a * (o.b.x + o.b.w) + o.e
      const y0 = o.d * o.b.y + o.f, y1 = o.d * (o.b.y + o.b.h) + o.f
      return { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) }
    }
  }
}

/** Apply x' = sx*x + tx, y' = sy*y + ty (negative scale = mirror). */
export function transform(o: VObj, sx: number, sy: number, tx: number, ty: number): VObj {
  const X = (x: number) => sx * x + tx
  const Y = (y: number) => sy * y + ty
  switch (o.kind) {
    case "rect": {
      const x1 = X(o.x), x2 = X(o.x + o.w), y1 = Y(o.y), y2 = Y(o.y + o.h)
      return { ...o, x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) }
    }
    case "ellipse": return { ...o, cx: X(o.cx), cy: Y(o.cy), rx: Math.abs(sx) * o.rx, ry: Math.abs(sy) * o.ry }
    case "line": return { ...o, x1: X(o.x1), y1: Y(o.y1), x2: X(o.x2), y2: Y(o.y2) }
    case "path": return { ...o, pts: o.pts.map(([x, y]) => [X(x), Y(y)] as [number, number]) }
    case "text": return { ...o, x: X(o.x), y: Y(o.y), size: Math.max(1, o.size * Math.abs(sy)) }
    case "raw": return { ...o, a: o.a * sx, d: o.d * sy, e: sx * o.e + tx, f: sy * o.f + ty }
    case "group": return { ...o, items: o.items.map(i => transform(i, sx, sy, tx, ty)) }
  }
}
export const move = (o: VObj, dx: number, dy: number) => transform(o, 1, 1, dx, dy)
export const scaleAbout = (o: VObj, ax: number, ay: number, sx: number, sy: number) => transform(o, sx, sy, ax - sx * ax, ay - sy * ay)
export const flip = (o: VObj, horizontal: boolean, c: number) => (horizontal ? transform(o, -1, 1, 2 * c, 0) : transform(o, 1, -1, 0, 2 * c))

export function union(boxes: BBox[]): BBox | null {
  if (!boxes.length) return null
  const x0 = Math.min(...boxes.map(b => b.x)), y0 = Math.min(...boxes.map(b => b.y))
  const x1 = Math.max(...boxes.map(b => b.x + b.w)), y1 = Math.max(...boxes.map(b => b.y + b.h))
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

function pathD(pts: [number, number][]): string {
  if (pts.length === 1) return `M${num(pts[0][0])} ${num(pts[0][1])}l0.01 0`
  let d = `M${num(pts[0][0])} ${num(pts[0][1])}`
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2
    d += `Q${num(pts[i][0])} ${num(pts[i][1])} ${num(mx)} ${num(my)}`
  }
  const last = pts[pts.length - 1]
  return d + `L${num(last[0])} ${num(last[1])}`
}

export function render(o: VObj): string {
  const op = (name: string, v: number | undefined) => (v !== undefined && v < 1 ? ` ${name}="${num(Math.max(0, v))}"` : "")
  const st = (s: Style) =>
    `fill="${s.fill}"${op("fill-opacity", s.fo)} stroke="${s.stroke}"${op("stroke-opacity", s.so)} stroke-width="${num(s.sw)}" stroke-linecap="round" stroke-linejoin="round"`
  switch (o.kind) {
    case "rect": return `<rect x="${num(o.x)}" y="${num(o.y)}" width="${num(o.w)}" height="${num(o.h)}" ${st(o.st)}/>`
    case "ellipse": return `<ellipse cx="${num(o.cx)}" cy="${num(o.cy)}" rx="${num(o.rx)}" ry="${num(o.ry)}" ${st(o.st)}/>`
    case "line": return `<line x1="${num(o.x1)}" y1="${num(o.y1)}" x2="${num(o.x2)}" y2="${num(o.y2)}" ${st({ ...o.st, fill: "none" })}/>`
    case "path": return `<path d="${pathD(o.pts)}" ${st({ ...o.st, fill: "none" })}/>`
    case "text": return `<text x="${num(o.x)}" y="${num(o.y)}" font-size="${num(o.size)}" font-family="Helvetica, Arial, sans-serif" fill="${o.st.fill}"${op("fill-opacity", o.st.fo)}>${esc(o.text)}</text>`
    case "group": return `<g>${o.items.map(render).join("")}</g>`
    case "raw": return `<g transform="matrix(${num(o.a)} 0 0 ${num(o.d)} ${num(o.e)} ${num(o.f)})">${o.markup}</g>`
  }
}

/** Bounds of the visible artwork, including half the stroke width. */
function visualBounds(o: VObj): BBox | null {
  if (o.kind === "group") return union(o.items.map(visualBounds).filter((b): b is BBox => !!b))
  const b = bbox(o)
  const pad = "st" in o && o.kind !== "text" && o.st.stroke !== "none" ? o.st.sw / 2 : 0
  return { x: b.x - pad, y: b.y - pad, w: b.w + 2 * pad, h: b.h + 2 * pad }
}
export function contentBounds(objs: VObj[]): BBox | null {
  return union(objs.map(visualBounds).filter((b): b is BBox => !!b))
}

/**
 * Serialise to a Scratch-ready SVG: cropped to the artwork and moved to the origin (like Scratch's own
 * editor). `center` is the rotation centre in canvas units; the returned cx/cy are relative to the crop.
 */
export function exportSvg(objs: VObj[], defs: string, center: Pt) {
  const b = contentBounds(objs)
  if (!b) return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2" viewBox="0 0 2 2"/>`, cx: 1, cy: 1, w: 2, h: 2 }
  const x0 = Math.floor(b.x), y0 = Math.floor(b.y)
  const w = Math.max(1, Math.ceil(b.x + b.w) - x0), h = Math.max(1, Math.ceil(b.y + b.h) - y0)
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    defs + `<g transform="translate(${-x0} ${-y0})">${objs.map(render).join("")}</g></svg>`
  return { svg, cx: center.x - x0, cy: center.y - y0, w, h }
}

/** Scale factors for dragging handle `h` of `b` to `p`: corners keep proportions, edges scale one axis. */
export function resizeParams(b: BBox, h: string, p: Pt) {
  const left = h.includes("w"), right = h.includes("e"), top = h.includes("n"), bottom = h.includes("s")
  const ax = left ? b.x + b.w : right ? b.x : b.x + b.w / 2
  const ay = top ? b.y + b.h : bottom ? b.y : b.y + b.h / 2
  const hx = left ? b.x : right ? b.x + b.w : null
  const hy = top ? b.y : bottom ? b.y + b.h : null
  let sx = 1, sy = 1
  if (hx !== null && hy !== null) {
    const dx = hx - ax, dy = hy - ay
    sx = sy = ((p.x - ax) * dx + (p.y - ay) * dy) / (dx * dx + dy * dy || 1)
  } else if (hx !== null) sx = (p.x - ax) / (hx - ax || 1)
  else if (hy !== null) sy = (p.y - ay) / (hy - ay || 1)
  const clamp = (s: number) => (Math.abs(s) < 0.02 ? (s < 0 ? -0.02 : 0.02) : s)
  return { ax, ay, sx: clamp(sx), sy: clamp(sy) }
}
export function resizeObj(orig: VObj, b: BBox, h: string, p: Pt): VObj {
  const { ax, ay, sx, sy } = resizeParams(b, h, p)
  return scaleAbout(orig, ax, ay, sx, sy)
}

// ---- grouping, cloning, styling
export const groupObjs = (items: VObj[]): VObj => ({ id: vid(), kind: "group", items })
export const ungroupObj = (o: VObj): VObj[] => (o.kind === "group" ? o.items : [o])

/** A copy with fresh ids (also inside groups). */
export function cloneObj(o: VObj): VObj {
  return o.kind === "group" ? { ...o, id: vid(), items: o.items.map(cloneObj) } : { ...o, id: vid() }
}

/** Apply a style change to an object (and everything inside a group). Raw artwork has no style and is left alone. */
export function restyleObj(o: VObj, patch: Partial<Style>): VObj {
  if (o.kind === "group") return { ...o, items: o.items.map(i => restyleObj(i, patch)) }
  if (!("st" in o)) return o
  if (o.kind === "text") return { ...o, st: { ...o.st, ...(patch.fill !== undefined ? { fill: patch.fill } : {}), ...(patch.fo !== undefined ? { fo: patch.fo } : {}) } }
  const st = { ...o.st, ...patch }
  if (o.kind === "line" || o.kind === "path") return { ...o, st: { ...st, fill: "none" } }
  return { ...o, st }
}

/** The first style found in an object (for showing in the colour fields). */
export function styleOf(o: VObj): Style | null {
  if (o.kind === "group") { for (const i of o.items) { const s = styleOf(i); if (s) return s } return null }
  return "st" in o ? o.st : null
}

export const intersects = (a: BBox, b: BBox) => a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y
