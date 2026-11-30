import { Parser } from "nearley"
import { grammarFor, Scope } from "./dynamic-grammar"
import { locate, normalize } from "./format"
import type { Script } from "./ast"

export type ParseResult = { ok: true; scripts: Script[] } | { ok: false; error: string; line: number; col: number }

/** Safe parse: never throws. `scope` = variable/list names visible to this sprite. */
export function parseTosh(source: string, scope: Scope = { vars: [], lists: [] }): ParseResult {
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
  return { ok: true, scripts: parser.results[0] as Script[] } // first parse if ambiguous
}
