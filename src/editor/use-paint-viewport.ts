/**
 * Touch gestures for the paint editors: pinch to zoom, two-finger pan, and hand-tool dragging.
 * Zoom is always anchored on the point between the fingers (or the viewport centre for buttons),
 * so the artwork under the fingers stays put.
 */
import { useCallback, useEffect, useRef, type MutableRefObject, type RefObject } from "react"
import { flushSync } from "react-dom"

interface Options {
  scroller: RefObject<HTMLDivElement | null>
  zoom: number
  setZoom(z: number): void
  min: number
  max: number
  /** true while a gesture owns the pointers, so the canvas must not draw */
  gesture: MutableRefObject<boolean>
  /** hand tool selected: dragging with mouse / pen / one finger pans the canvas */
  pan: boolean
}

export function usePaintViewport({ scroller, zoom, setZoom, min, max, gesture, pan }: Options) {
  const latest = useRef({ zoom, setZoom, min, max })
  latest.current = { zoom, setZoom, min, max }
  const pinching = useRef(false)

  /** Zoom to `z`, keeping the content under (clientX, clientY) — or the viewport centre — in place. */
  const zoomTo = useCallback((z: number, clientX?: number, clientY?: number) => {
    const el = scroller.current
    if (!el) return
    const { zoom: z0, min: lo, max: hi } = latest.current
    const next = Math.min(hi, Math.max(lo, z))
    const r = el.getBoundingClientRect()
    const vx = (clientX ?? r.left + el.clientWidth / 2) - r.left
    const vy = (clientY ?? r.top + el.clientHeight / 2) - r.top
    const cx = (el.scrollLeft + vx) / z0
    const cy = (el.scrollTop + vy) / z0
    if (Math.abs(next - z0) > 1e-4) flushSync(() => latest.current.setZoom(next))
    el.scrollLeft = cx * next - vx
    el.scrollTop = cy * next - vy
  }, [scroller])

  // pinch zoom + two-finger pan
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    let start: { d: number; z: number; mx: number; my: number } | null = null
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)
    const mid = (t: TouchList) => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 })

    const down = (e: TouchEvent) => {
      if (e.touches.length !== 2) return
      const m = mid(e.touches)
      start = { d: Math.max(1, dist(e.touches)), z: latest.current.zoom, mx: m.x, my: m.y }
      pinching.current = true
      gesture.current = true
      e.preventDefault()
    }
    const move = (e: TouchEvent) => {
      if (!start || e.touches.length !== 2) return
      e.preventDefault()
      const m = mid(e.touches)
      // pan by how far the two fingers moved together...
      el.scrollLeft += start.mx - m.x
      el.scrollTop += start.my - m.y
      start.mx = m.x; start.my = m.y
      // ...then zoom around the midpoint
      zoomTo(start.z * (dist(e.touches) / start.d), m.x, m.y)
    }
    const up = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        start = null
        pinching.current = false
        gesture.current = false
      }
    }
    el.addEventListener("touchstart", down, { passive: false })
    el.addEventListener("touchmove", move, { passive: false })
    el.addEventListener("touchend", up)
    el.addEventListener("touchcancel", up)
    return () => {
      el.removeEventListener("touchstart", down)
      el.removeEventListener("touchmove", move)
      el.removeEventListener("touchend", up)
      el.removeEventListener("touchcancel", up)
      pinching.current = false
    }
  }, [scroller, zoomTo, gesture])

  // hand tool: grab and drag the canvas
  useEffect(() => {
    const el = scroller.current
    if (!el || !pan) return
    let from: { x: number; y: number; sl: number; st: number } | null = null
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || pinching.current) return
      from = { x: e.clientX, y: e.clientY, sl: el.scrollLeft, st: el.scrollTop }
      gesture.current = true
      el.setPointerCapture(e.pointerId)
      el.style.cursor = "grabbing"
      e.preventDefault()
    }
    const move = (e: PointerEvent) => {
      if (!from || pinching.current) return
      el.scrollLeft = from.sl - (e.clientX - from.x)
      el.scrollTop = from.st - (e.clientY - from.y)
    }
    const up = () => {
      if (!from) return
      from = null
      gesture.current = false
      el.style.cursor = "grab"
    }
    el.style.cursor = "grab"
    el.addEventListener("pointerdown", down)
    el.addEventListener("pointermove", move)
    el.addEventListener("pointerup", up)
    el.addEventListener("pointercancel", up)
    return () => {
      el.style.cursor = ""
      el.removeEventListener("pointerdown", down)
      el.removeEventListener("pointermove", move)
      el.removeEventListener("pointerup", up)
      el.removeEventListener("pointercancel", up)
      from = null
      gesture.current = false
    }
  }, [pan, scroller, gesture])

  return { zoomTo }
}
