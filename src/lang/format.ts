/**
 * Block-structure helpers shared by the indenter and the parser wrapper.
 * Tosh3 nests with explicit `end` / `else` lines, so block depth is a running
 * count over the lines rather than something stored in the AST: an opener adds
 * one level, `end` removes one, and `else` swaps one body for the next.
 */

const COMMENT = /^((?:[^"'/]|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/(?!\/))*)\/\/.*$/

/** Line text with any trailing `// comment` and surrounding whitespace removed. */
export function code(line: string): string {
  return line.replace(COMMENT, "$1").trim()
}

export const isEnd = (t: string) => t === "end"
export const isElse = (t: string) => t === "else"
/** Lines that open a block: forever / repeat … / repeat until … / if … then / define … */
export const isOpener = (t: string) => /^(forever|repeat\b.*|if\b.*\bthen|define\b.*)$/.test(t)

/** Block depth after the given lines (blank lines and comments are ignored). */
export function depthAfter(lines: string[]): number {
  let depth = 0
  for (const line of lines) {
    const t = code(line)
    if (!t) continue
    if (isEnd(t)) depth = Math.max(0, depth - 1)
    else if (isOpener(t)) depth++
    // `else` closes one mouth and opens another: net zero
  }
  return depth
}

/**
 * Indent depth for a line, given all text before it and the line's own text.
 * `end` / `else` are outdented one level relative to their body.
 */
export function indentDepth(textBefore: string, lineText: string): number {
  const lines = textBefore.split("\n")
  if (textBefore.endsWith("\n")) lines.pop() // drop the empty tail after the final newline
  const depth = depthAfter(lines)
  const t = code(lineText)
  return isEnd(t) || isElse(t) ? Math.max(0, depth - 1) : depth
}

export interface Normalized {
  text: string
  /** original 1-based line number of each line of `text` */
  lineMap: number[]
  /** map an offset in `text` back to an offset in the original source */
  toOriginal(offset: number): number
}

/** The line with any `// comment` replaced by spaces (same length, so offsets stay valid). */
export function blankComment(line: string): string {
  const m = COMMENT.exec(line)
  return m && m[1].length < line.length ? m[1] + " ".repeat(line.length - m[1].length) : line
}

/**
 * Parser input. The grammar has no blank-line or comment rules inside blocks, so:
 *  - comments are blanked out (kept as spaces) and comment-only lines are dropped;
 *  - whitespace-only lines inside blocks are dropped;
 *  - between scripts, runs of blank lines collapse to one (the grammar allows exactly one).
 * `toOriginal` maps parser offsets back to the original text for error messages.
 */
export function normalize(source: string): Normalized {
  const lines = source.split("\n")
  const removed: { at: number; len: number }[] = [] // `at` = offset in normalized text
  const out: string[] = []
  const lineMap: number[] = [] // normalized line index -> original line number
  let depth = 0
  let normPos = 0
  let prevBlank = true // blank lines at the very start are padding anyway
  lines.forEach((line, i) => {
    const sep = i < lines.length - 1 ? 1 : 0 // newline following this line
    const clean = blankComment(line)
    const t = code(line)
    const commentOnly = !line.trim() ? false : !t
    const blank = !clean.trim()
    if (commentOnly || (blank && (depth > 0 || prevBlank))) {
      removed.push({ at: normPos, len: line.length + sep })
    } else {
      out.push(clean)
      lineMap.push(i + 1)
      normPos += clean.length + sep
      prevBlank = blank
      if (t) {
        if (isEnd(t)) depth = Math.max(0, depth - 1)
        else if (isOpener(t)) depth++
      }
    }
  })
  return {
    text: out.join("\n"),
    lineMap,
    toOriginal(offset) {
      let o = offset
      for (const r of removed) if (r.at <= offset) o += r.len
      return o
    },
  }
}

/** 1-based line and column of a character offset. */
export function locate(source: string, offset: number): { line: number; col: number } {
  const at = Math.max(0, Math.min(offset, source.length))
  const before = source.slice(0, at)
  return { line: before.split("\n").length, col: at - (before.lastIndexOf("\n") + 1) + 1 }
}
