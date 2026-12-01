import { useCallback, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react"

export interface DragPos { x: number; y: number }

/**
 * Drags a floating overlay around with plain pointer events.
 *
 * Spread `handleProps` on the part the user grabs (the overlay's title bar) and apply
 * `style` to the overlay itself; `pos` is kept as a translate so the layout never jumps.
 */
export function useDraggable(initial: DragPos = { x: 0, y: 0 }) {
  const [pos, setPos] = useState<DragPos>(initial)
  const drag = useRef<{ id: number; fromX: number; fromY: number; startX: number; startY: number } | null>(null)

  const onPointerDown = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* not capturable */ }
    drag.current = { id: e.pointerId, fromX: pos.x, fromY: pos.y, startX: e.clientX, startY: e.clientY }
  }, [pos.x, pos.y])

  const onPointerMove = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    e.preventDefault()
    setPos({ x: d.fromX + (e.clientX - d.startX), y: d.fromY + (e.clientY - d.startY) })
  }, [])

  const stop = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (drag.current?.id !== e.pointerId) return
    drag.current = null
    try { e.currentTarget.releasePointerCapture(e.pointerId) } catch { /* already released */ }
  }, [])

  return {
    pos,
    style: { transform: `translate(${pos.x}px, ${pos.y}px)`, touchAction: "none" } as CSSProperties,
    handleProps: { onPointerDown, onPointerMove, onPointerUp: stop, onPointerCancel: stop },
  }
}
