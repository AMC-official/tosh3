import { useCallback, useRef, useState } from "react"

/** How many undo steps are kept; the oldest ones are dropped. */
export const HISTORY_LIMIT = 50
/**
 * Edits closer together than this share one undo step, so typing a line or
 * dragging a sprite is undone in one go instead of one keystroke at a time.
 */
export const GROUP_MS = 600
/** …but a single step never spans more than this, however fast you type. */
export const GROUP_MAX_MS = 1500

interface HistoryState<T> {
  present: T
  past: T[]
  future: T[]
}

export interface History<T> {
  /** The current value. */
  state: T
  /** Record an edit; same updater signature as useState's setter. */
  set: (fn: (prev: T) => T) => void
  /** Replace the value without recording a step (open or restore a project). */
  reset: (next: T) => void
  /** Step back one edit; true when something was undone. */
  undo: () => boolean
  /** Step forward one edit; true when something was redone. */
  redo: () => boolean
  canUndo: boolean
  canRedo: boolean
}

/**
 * Undo/redo around a single state value. An updater that returns the very same
 * value records nothing, so callers can keep using `set` exactly like a useState
 * setter (that also keeps the code editor's text reloads out of the history).
 */
export function useHistory<T>(initial: T): History<T> {
  const [hist, setHist] = useState<HistoryState<T>>({ present: initial, past: [], future: [] })
  const now = useRef(hist)
  now.current = hist
  const lastAt = useRef(-Infinity) // last edit, for grouping quick changes
  const groupAt = useRef(-Infinity) // first edit of the current group

  const commit = useCallback((next: HistoryState<T>) => {
    now.current = next
    setHist(next)
  }, [])

  const set = useCallback((fn: (prev: T) => T) => {
    const cur = now.current
    const present = fn(cur.present)
    if (Object.is(present, cur.present)) return
    const at = Date.now()
    const group = cur.past.length > 0 && at - lastAt.current < GROUP_MS && at - groupAt.current < GROUP_MAX_MS
    lastAt.current = at
    if (!group) groupAt.current = at
    commit({
      present,
      past: group ? cur.past : [...cur.past, cur.present].slice(-HISTORY_LIMIT),
      future: [],
    })
  }, [commit])

  const reset = useCallback((next: T) => {
    lastAt.current = groupAt.current = -Infinity
    commit({ present: next, past: [], future: [] })
  }, [commit])

  const undo = useCallback(() => {
    const cur = now.current
    if (!cur.past.length) return false
    lastAt.current = groupAt.current = -Infinity
    commit({
      present: cur.past[cur.past.length - 1],
      past: cur.past.slice(0, -1),
      future: [cur.present, ...cur.future].slice(0, HISTORY_LIMIT),
    })
    return true
  }, [commit])

  const redo = useCallback(() => {
    const cur = now.current
    if (!cur.future.length) return false
    lastAt.current = groupAt.current = -Infinity
    commit({
      present: cur.future[0],
      past: [...cur.past, cur.present].slice(-HISTORY_LIMIT),
      future: cur.future.slice(1),
    })
    return true
  }, [commit])

  return { state: hist.present, set, reset, undo, redo, canUndo: hist.past.length > 0, canRedo: hist.future.length > 0 }
}
