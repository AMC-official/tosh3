import { vid, type BBox, type VObj } from "./model"

const NS = "http://www.w3.org/2000/svg"
const BAD_TAGS = new Set(["script", "foreignobject", "iframe", "object", "embed", "audio", "video"])
const SKIP = new Set(["defs", "style", "title", "desc", "metadata"])

/** Imported SVG is injected into the page, so strip anything that could run code. */
function sanitize(el: Element) {
  for (const child of Array.from(el.children)) {
    if (BAD_TAGS.has(child.localName.toLowerCase())) child.remove()
    else sanitize(child)
  }
  for (const a of Array.from(el.attributes)) {
    const n = a.name.toLowerCase()
    const v = a.value.trim().toLowerCase()
    if (n.startsWith("on") || ((n === "href" || n === "xlink:href") && v.startsWith("javascript:"))) el.removeAttribute(a.name)
  }
}

function measure(markups: string[]): (BBox | null)[] {
  const host = document.createElementNS(NS, "svg")
  host.setAttribute("style", "position:absolute;left:-99999px;top:0;width:10px;height:10px;visibility:hidden")
  document.body.appendChild(host)
  const out = markups.map(m => {
    const g = document.createElementNS(NS, "g")
    g.innerHTML = m
    host.appendChild(g)
    try {
      const b = (g as unknown as SVGGraphicsElement).getBBox()
      return b.width > 0 || b.height > 0 ? { x: b.x, y: b.y, w: b.width, h: b.height } : null
    } catch { return null }
  })
  host.remove()
  return out
}

/**
 * Split an SVG costume into editable objects (one per top-level element), positioned so the costume's
 * rotation centre (cx, cy, in SVG pixels) lands in the middle of the canvas (CW x CH).
 */
export function importSvg(text: string, cx: number, cy: number, CW: number, CH: number): { objs: VObj[]; defs: string } | null {
  const doc = new DOMParser().parseFromString(text, "image/svg+xml")
  const root = doc.documentElement
  if (!root || root.localName.toLowerCase() !== "svg" || doc.querySelector("parsererror")) return null
  sanitize(root)

  const vb = (root.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number)
  const hasVb = vb.length === 4 && vb.every(Number.isFinite)
  const width = parseFloat(root.getAttribute("width") ?? "")
  const scale = hasVb && Number.isFinite(width) && vb[2] > 0 ? width / vb[2] : 1
  const vbX = hasVb ? vb[0] : 0, vbY = hasVb ? vb[1] : 0

  const ser = new XMLSerializer()
  const kids = Array.from(root.children)
  const defs = kids.filter(c => c.localName === "defs" || c.localName === "style").map(c => ser.serializeToString(c)).join("")
  const content = kids.filter(c => !SKIP.has(c.localName.toLowerCase()))
  const markups = content.map(c => ser.serializeToString(c))
  const boxes = measure(markups)

  const objs: VObj[] = []
  markups.forEach((markup, i) => {
    const b = boxes[i]
    if (!b) return
    objs.push({ id: vid(), kind: "raw", markup, b, a: scale, d: scale, e: CW / 2 - cx - vbX * scale, f: CH / 2 - cy - vbY * scale })
  })
  return { objs, defs }
}
