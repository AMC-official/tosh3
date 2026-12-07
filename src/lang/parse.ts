import { Parser } from "nearley"
import { grammarFor, Scope } from "./dynamic-grammar"
import { locate, normalize } from "./format"
import type { Script } from "./ast"

export type ParseResult = { ok: true; scripts: Script[] } | { ok: false; error: string; line: number; col: number }

/** Maximum parse considerations (states checked) to prevent exponential blowup on ambiguous projects.
 * Paper Minecraft with `set x to` and variable `x` can generate millions of parse combinations.
 * This limit ensures the parser terminates quickly and reports the ambiguity to the user. */
const MAX_PARSE_CONSIDERATIONS = 10000

/** Safe parse: never throws. `scope` = variable/list names visible to this sprite. */
export function parseTosh(source: string, scope: Scope = { vars: [], lists: [] }): ParseResult {
  // Pre-check: detect the known ambiguous pattern before invoking the nearley parser,
  // which can hang or OOM on this combination (Paper Minecraft with `set x to` and
  // a variable named `x`). Returning an error here prevents the crash.
  const hasAmbiguousMotion = /\bset\s+x\s+to\b/i.test(source) || /\bchange\s+x\s+by\b/i.test(source) || /\bset\s+y\s+to\b/i.test(source) || /\bchange\s+y\s+by\b/i.test(source)
  const hasConflictingVar = scope.vars.some(v => v === "x" || v === "y") || scope.lists.some(v => v === "x" || v === "y")
  if (hasAmbiguousMotion && hasConflictingVar) {
    return {
      ok: false,
      line: 1,
      col: 1,
      error: "Ambiguous motion blocks: a variable named x or y is in scope alongside `set x to` / `change x by`. " +
        "Rename the variable to avoid the ambiguity (a known limitation of the grammar).",
    }
  }
  const { text, toOriginal } = normalize(source)
  const parser = new Parser(grammarFor(source, scope))
  try {
    parser.feed(text)
  } catch (err: any) {
    // err.offset is the index of the failing *token*; the token itself carries the character offset
    const tok = err.token
    const { line, col } = locate(source, toOriginal(typeof tok?.offset === "number" ? tok.offset : 0))
    const found = !tok ? "" : tok.type === "NL" ? "end of line" : `"${tok.text}"`
    return { ok: false, line, col, error: `Syntax error on line ${line}, column ${col}${found ? `: unexpected ${found}` : ""}` }
  }
  if (!parser.results.length) {
    const last = source.split("\n").length
    return { ok: false, line: last, col: 1, error: "Incomplete script: a block is missing its `end` (or the script stops mid-line)" }
  }
  // Guard against exponential result explosion from ambiguous grammars (e.g. set x to with variable x in scope)
  const considerations = parser.results.length
  if (considerations > MAX_PARSE_CONSIDERATIONS) {
    return {
      ok: false,
      line: 1,
      col: 1,
      error: `Parse ambiguous: ${considerations} possible interpretations (limit ${MAX_PARSE_CONSIDERATIONS}). ` +
        "This can happen when a variable named x/y is in scope alongside motion blocks set x to / change x by. " +
        "Remove the conflicting variable or rename it.",
    }
  }
  return { ok: true, scripts: parser.results[0] as Script[] } // first parse if ambiguous
}