import { Parser, type Grammar } from "nearley"
import { grammarFor, type Scope } from "./dynamic-grammar"
import { commands } from "./scratch-blocks"

/** Reserved words that appear in `set <word> to` / `change <word> by` blocks.
 * Derived from the block tables so every ambiguous keyword is covered. */
const RESERVED_SET_CHANGE_WORDS: string[] = (() => {
  const words = new Set<string>()
  for (const info of Object.values(commands)) {
    const spec = info.spec
    const m1 = /^set\s+(\w+)\s+to\b/i.exec(spec)
    if (m1) words.add(m1[1].toLowerCase())
    const m2 = /^change\s+(\w+)\s+by\b/i.exec(spec)
    if (m2) words.add(m2[1].toLowerCase())
  }
  return [...words]
})()
import { code, isEnd, isOpener, locate, normalize } from "./format"
import type { Script } from "./ast"

/** A syntax problem recovery could localise. Everything else in the file still compiled. */
export interface SourceError { line: number; col: number; message: string }

/**
 * `ok` means "the target produced scripts". `errors` lists the lines recovery had to drop; an empty
 * list is a clean parse. `ok: false` means nothing could be compiled (the problem is structural, or
 * the grammar is ambiguous), and the single `error` describes it.
 */
export type ParseResult =
  | { ok: true; scripts: Script[]; errors: SourceError[] }
  | { ok: false; error: string; line: number; col: number }

/** Maximum parse considerations (states checked) to prevent exponential blowup on ambiguous projects.
 * Paper Minecraft with `set x to` and variable `x` can generate millions of parse combinations.
 * This limit ensures the parser terminates quickly and reports the ambiguity to the user. */
const MAX_PARSE_CONSIDERATIONS = 10000

/** Give up dropping bad lines after this many; recovery that far gone reports the original error instead. */
const MAX_RECOVERED_ERRORS = 25

type Raw =
  | { ok: true; scripts: Script[] }
  | { ok: false; kind: "syntax" | "incomplete" | "ambiguous"; offset: number; detail: string }

/** Run the grammar over `text`. Never throws. */
function runParser(grammar: Grammar, text: string): Raw {
  const parser = new Parser(grammar)
  try {
    parser.feed(text)
  } catch (err: any) {
    // err.offset is the index of the failing *token*; the token itself carries the character offset
    const tok = err?.token
    const offset = typeof tok?.offset === "number" ? tok.offset : text.length
    const found = !tok ? "" : tok.type === "NL" ? "end of line" : `"${tok.text}"`
    return { ok: false, kind: "syntax", offset, detail: found ? `unexpected ${found}` : "unexpected end of input" }
  }
  if (!parser.results.length)
    return { ok: false, kind: "incomplete", offset: text.length, detail: "a block is missing its `end` (or the script stops mid-line)" }
  if (parser.results.length > MAX_PARSE_CONSIDERATIONS)
    return { ok: false, kind: "ambiguous", offset: 0, detail: `${parser.results.length} possible interpretations (limit ${MAX_PARSE_CONSIDERATIONS})` }
  return { ok: true, scripts: parser.results[0] as Script[] } // first parse if ambiguous
}

/** One top-level script: consecutive non-blank lines. `index` is its first line in the normalized text. */
interface Chunk { index: number; lines: string[] }

/** The grammar separates scripts with a blank line, so that is also how recovery cuts them apart. */
function splitScripts(text: string): Chunk[] {
  const chunks: Chunk[] = []
  let current: Chunk | null = null
  text.split("\n").forEach((line, i) => {
    if (!line.trim()) { current = null; return }
    if (!current) { current = { index: i, lines: [] }; chunks.push(current) }
    current.lines.push(line)
  })
  return chunks
}

/** Index in `lines` of the last block opener that never gets its `end`. */
function unclosedOpener(lines: string[]): number | null {
  const open: number[] = []
  lines.forEach((line, i) => {
    const t = code(line)
    if (!t) return
    if (isEnd(t)) open.pop()
    else if (isOpener(t)) open.push(i)
  })
  return open.length ? open[open.length - 1] : null
}

/** A problem found while recovering, in normalized-text coordinates. */
interface RawError { index: number; col: number; detail: string }

/**
 * Parse one script on its own; when it fails, blank the line the parser chokes on and try again, so the
 * rest of the script (and every other script) still compiles. Returns null when the script is simply
 * ambiguous, which line dropping cannot fix.
 */
function recoverChunk(chunk: Chunk, grammar: Grammar): { scripts: Script[]; problems: RawError[] } | null {
  const lines = chunk.lines.slice()
  const masked = new Set<number>()
  const problems: RawError[] = []
  for (;;) {
    const text = lines.join("\n")
    const r = runParser(grammar, text)
    if (r.ok) return { scripts: r.scripts, problems }
    if (r.kind === "ambiguous") return null
    const at = locate(text, r.offset)
    let idx = at.line - 1
    let col = at.col
    // Running out of input means an opener never got its `end`: blame the opener, not the last line.
    if (r.kind === "incomplete") {
      const open = unclosedOpener(lines)
      if (open !== null) { idx = open; col = 1 }
    }
    if (idx < 0 || idx >= lines.length || masked.has(idx) || problems.length >= MAX_RECOVERED_ERRORS) {
      // No progress possible: give up on this script but keep the problems found so far.
      if (!problems.length) problems.push({ index: chunk.index + Math.max(0, Math.min(idx, lines.length - 1)), col, detail: r.detail })
      return { scripts: [], problems }
    }
    problems.push({ index: chunk.index + idx, col, detail: r.detail })
    masked.add(idx)
    lines[idx] = ""
  }
}

/**
 * Re-parse the file script by script, dropping only the lines that fail. Returns null when the failure
 * is not line-local (no bad line was found), so the caller can report the original whole-file error.
 */
function recover(text: string, grammar: Grammar): { scripts: Script[]; problems: RawError[] } | null {
  const chunks = splitScripts(text)
  if (!chunks.length) return null
  const scripts: Script[] = []
  const problems: RawError[] = []
  for (const chunk of chunks) {
    if (problems.length >= MAX_RECOVERED_ERRORS) return null
    const res = recoverChunk(chunk, grammar)
    if (!res) return null
    scripts.push(...res.scripts)
    problems.push(...res.problems)
  }
  return problems.length ? { scripts, problems } : null
}

/** Safe parse: never throws. `scope` = variable/list names visible to this sprite. */
export function parseTosh(source: string, scope: Scope = { vars: [], lists: [] }): ParseResult {
  const { text, lineMap, toOriginal } = normalize(source)
  // Pre-check on normalized, code-only text (comments and string literals stripped),
  // so it doesn't false-positive inside string literals/comments.
  const codeOnly = text.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, m => " ".repeat(m.length))
  const reservedRe = new RegExp("\\b(set|change)\\s+(" + RESERVED_SET_CHANGE_WORDS.join("|") + ")\\s+(to|by)\\b", "i")
  const hasAmbiguousSetChange = reservedRe.test(codeOnly)
  const hasConflictingVar = scope.vars.some(v => RESERVED_SET_CHANGE_WORDS.includes(v.toLowerCase())) ||
    scope.lists.some(v => RESERVED_SET_CHANGE_WORDS.includes(v.toLowerCase()))
  if (hasAmbiguousSetChange && hasConflictingVar) {
    return {
      ok: false,
      line: 1,
      col: 1,
      error: "Ambiguous motion blocks: a variable named " + RESERVED_SET_CHANGE_WORDS.join("/") + " is in scope alongside `set ... to` / `change ... by`. " +
        "Rename the variable to avoid the ambiguity (a known limitation of the grammar).",
    }
  }
  const grammar = grammarFor(source, scope)
  const whole = runParser(grammar, text)
  if (whole.ok) return { ok: true, scripts: whole.scripts, errors: [] }

  /** Report the whole-file failure (used when line-local recovery cannot help). */
  const failure = (): ParseResult => {
    if (whole.kind === "ambiguous") {
      return {
        ok: false,
        line: 1,
        col: 1,
        error: `Parse ambiguous: ${whole.detail}. ` +
          "This can happen when a variable named x/y is in scope alongside motion blocks set x to / change x by. " +
          "Remove the conflicting variable or rename it.",
      }
    }
    const { line, col } = locate(source, toOriginal(whole.offset))
    if (whole.kind === "incomplete")
      return { ok: false, line, col, error: "Incomplete script: a block is missing its `end` (or the script stops mid-line)" }
    return { ok: false, line, col, error: `Syntax error on line ${line}, column ${col}: ${whole.detail}` }
  }
  if (whole.kind === "ambiguous") return failure()

  // One typo should not throw the whole project away: re-parse script by script and skip bad lines.
  const recovered = recover(text, grammar)
  if (!recovered) return failure()
  const errors: SourceError[] = recovered.problems.map(p => {
    const line = lineMap[p.index] ?? lineMap[lineMap.length - 1] ?? p.index + 1
    return { line, col: p.col, message: `Syntax error on line ${line}, column ${p.col}: ${p.detail}` }
  })
  return { ok: true, scripts: recovered.scripts, errors }
}

