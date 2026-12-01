import { useCallback, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react"

export interface DragPos { x: number; y: number }

const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(Math.max(v, lo), hi))

/**
 * Drags a floating overlay around with plain pointer events, kept inside its positioned parent.
 *
 * Attach `ref` to the overlay, spread `handleProps` on the part the user grabs (the title bar)
 * and apply `style` to the overlay; `pos` is kept as a translate so the layout never jumps.
 */
export function useDraggable(initial: DragPos = { x: 0, y: 0 }) {
  const [pos, setPos] = useState<DragPos>(initial)
  const posRef = useRef(initial)
  const el = useRef<HTMLDivElement | null>(null)
  const drag = useRef<{ id: number; fromX: number; fromY: number; startX: number; startY: number } | null>(null)

  const move = useCallback((x: number, y: number) => {
    posRef.current = { x, y }
    setPos({ x, y })
  }, [])

  const onPointerDown = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* not capturable */ }
    drag.current = { id: e.pointerId, fromX: posRef.current.x, fromY: posRef.current.y, startX: e.clientX, startY: e.clientY }
  }, [])

  const onPointerMove = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    e.preventDefault()
    let x = d.fromX + (e.clientX - d.startX)
    let y = d.fromY + (e.clientY - d.startY)
    const node = el.current
    const host = node?.offsetParent as HTMLElement | null
    if (node && host) {
      // the rect already contains the current translate, so the untransformed box starts at rect - pos
      const r = node.getBoundingClientRect()
      const h = host.getBoundingClientRect()
      const left = r.left - posRef.current.x
      const top = r.top - posRef.current.y
      x = clamp(x, h.left - left, h.right - (left + r.width))
      y = clamp(y, h.top - top, h.bottom - (top + r.height))
    }
    move(x, y)
  }, [move])

  const stop = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (drag.current?.id !== e.pointerId) return
    drag.current = null
    try { e.currentTarget.releasePointerCapture(e.pointerId) } catch { /* already released */ }
  }, [])

  return {
    pos,
    ref: el,
    style: { transform: `translate(${pos.x}px, ${pos.y}px)`, touchAction: "none" } as CSSProperties,
    handleProps: { onPointerDown, onPointerMove, onPointerUp: stop, onPointerCancel: stop },
  }
}
