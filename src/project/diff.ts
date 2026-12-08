import type { Project } from "./model"

export type DiffKind = "equal" | "add" | "del"

export interface DiffLine {
  kind: DiffKind
  text: string
  /** 1-based line number in the old text, when applicable. */
  oldLine?: number
  /** 1-based line number in the new text, when applicable. */
  newLine?: number
}

/**
 * Line-based diff (Myers-style on lines via LCS). Small and dependency-free; good enough for
 * comparing project snapshots. The result includes an `equal` run for unchanged lines.
 */
export function diffLines(oldText: string, newText: string): DiffLine[] {
  const a = splitLines(oldText)
  const b = splitLines(newText)
  // Fast path: identical.
  if (a.length === b.length && a.every((l, i) => l === b[i])) {
    return a.map((text, i) => ({ kind: "equal" as const, text, oldLine: i + 1, newLine: i + 1 }))
  }
  // For very large inputs, fall back to a simple prefix/suffix + middle change to avoid O(n*m) memory blowup.
  const MAX = 1200
  if (a.length > MAX || b.length > MAX) {
    return coarseDiff(a, b)
  }
  const n = a.length
  const m = b.length
  // LCS table.
  const dp: number[][] = Array.from({ length: n + 1 }, () => Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) {
    const row = dp[i]
    const next = dp[i + 1]
    const ai = a[i]
    for (let j = m - 1; j >= 0; j--) {
      row[j] = ai === b[j] ? next[j + 1] + 1 : Math.max(next[j], row[j + 1])
    }
  }
  // Walk back to produce the diff.
  const out: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ kind: "equal", text: a[i], oldLine: i + 1, newLine: j + 1 })
      i++; j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ kind: "del", text: a[i], oldLine: i + 1 })
      i++
    } else {
      out.push({ kind: "add", text: b[j], newLine: j + 1 })
      j++
    }
  }
  while (i < n) { out.push({ kind: "del", text: a[i], oldLine: i + 1 }); i++ }
  while (j < m) { out.push({ kind: "add", text: b[j], newLine: j + 1 }); j++ }
  return out
}

function splitLines(text: string): string[] {
  if (text === "") return []
  // Keep line contents without trailing \n; a trailing final newline doesn't create an extra empty line.
  const lines = text.replace(/\r\n/g, "\n").split("\n")
  if (lines.length > 0 && lines[lines.length - 1] === "" && (text.endsWith("\n") || text.endsWith("\r\n"))) {
    lines.pop()
  }
  return lines
}

function coarseDiff(a: string[], b: string[]): DiffLine[] {
  let prefix = 0
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++
  let suffix = 0
  while (suffix < a.length - prefix && suffix < b.length - prefix && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++
  const out: DiffLine[] = []
  for (let i = 0; i < prefix; i++) out.push({ kind: "equal", text: a[i], oldLine: i + 1, newLine: i + 1 })
  for (let i = prefix; i < a.length - suffix; i++) out.push({ kind: "del", text: a[i], oldLine: i + 1 })
  for (let j = prefix; j < b.length - suffix; j++) out.push({ kind: "add", text: b[j], newLine: j + 1 })
  for (let k = 0; k < suffix; k++) {
    const ai = a.length - suffix + k
    const bi = b.length - suffix + k
    out.push({ kind: "equal", text: a[ai], oldLine: ai + 1, newLine: bi + 1 })
  }
  return out
}

/**
 * Flatten a project into a readable text form (one block per sprite) so two snapshots can be diffed.
 * Includes each target's code plus a header with sprite name and variable/list declarations.
 */
export function projectToText(p: Project): string {
  const out: string[] = []
  for (const t of p.targets) {
    out.push(`# ${t.isStage ? "Stage" : "Sprite: " + t.name}`)
    if (!t.isStage) {
      if (t.vars.length) out.push(`vars: ${t.vars.join(", ")}`)
      if (t.lists.length) out.push(`lists: ${t.lists.join(", ")}`)
      if (t.costumes.length) out.push(`costumes: ${t.costumes.map(c => c.name).join(", ")}`)
      if (t.sounds.length) out.push(`sounds: ${t.sounds.map(s => s.name).join(", ")}`)
    }
    out.push(t.code)
    out.push("")
  }
  if (p.globalVars.length) out.unshift(`globals vars: ${p.globalVars.join(", ")}`)
  if (p.globalLists.length) out.unshift(`globals lists: ${p.globalLists.join(", ")}`)
  return out.join("\n")
}

/** A compact summary: counts of added/removed lines. */
export function diffStats(lines: DiffLine[]): { added: number; removed: number } {
  let added = 0
  let removed = 0
  for (const l of lines) {
    if (l.kind === "add") added++
    else if (l.kind === "del") removed++
  }
  return { added, removed }
}

/**
 * Collapse long unchanged runs, keeping `context` lines around changes.
 * Returns null markers represented as a special "skip" entry in the rendered form; we model skips
 * as DiffLine with kind "equal" and text "" plus a `skip` count via a wrapper type.
 */
export interface DiffHunkLine extends DiffLine {
  skip?: number
}

export function hunks(lines: DiffLine[], context = 3): DiffHunkLine[] {
  if (lines.length === 0) return []
  // Mark which lines are "near" a change.
  const keep = new Array<boolean>(lines.length).fill(false)
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].kind === "equal") continue
    for (let j = Math.max(0, i - context); j <= Math.min(lines.length - 1, i + context); j++) keep[j] = true
  }
  // If there are no changes, show a small preview (first lines) to confirm it's identical.
  const anyChange = lines.some(l => l.kind !== "equal")
  if (!anyChange) {
    const preview = lines.slice(0, Math.min(lines.length, 6))
    const out: DiffHunkLine[] = preview.map(l => ({ ...l }))
    if (lines.length > preview.length) out.push({ kind: "equal", text: "", skip: lines.length - preview.length })
    return out
  }
  const out: DiffHunkLine[] = []
  let i = 0
  while (i < lines.length) {
    if (keep[i]) { out.push({ ...lines[i] }); i++; continue }
    let j = i
    while (j < lines.length && !keep[j]) j++
    out.push({ kind: "equal", text: "", skip: j - i })
    i = j
  }
  return out
}
