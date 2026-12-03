/**
 * AST -> Tosh text, using the grammar's own `encode` functions.
 * For a value and a nonterminal, try each rule: its postprocessor's `encode` says how the value would be split
 * into the rule's symbols (or `false` if the rule can't have produced it); recurse; first success wins.
 * `encode` is the inverse of a rule's `decode`, so the output is valid Tosh3 source that parses back
 * to the same AST.
 */
import { indentDepth } from "./format"
import type { Block, Script } from "./ast"

export interface Rule {
  name: string
  symbols: any[]
  postprocess?: ((d: any[], ...rest: any[]) => any) & { encode?: (v: any) => any[] | false | undefined }
}
export interface Tok { type: string; text: string }

const MAX_DEPTH = 80
const NL: Tok = { type: "NL", text: "\n" }
const WS: Tok = { type: "WS", text: " " }

const textOf = (v: any): string => (v !== null && typeof v === "object" && !Array.isArray(v) ? String(v.text ?? v.value ?? v) : String(v))
const quote = (s: string) => `"${s.replace(/\r?\n/g, " ").replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`

export function makeEncoder(rules: Rule[]) {
  const byName = new Map<string, Rule[]>()
  for (const r of rules) {
    const list = byName.get(r.name)
    if (list) list.push(r)
    else byName.set(r.name, [r])
  }
  // Prefer keyword alternatives (`"random" __ "position"`) over generic ones (any string), so menus read naturally.
  const keywordOnly = (r: Rule) => r.symbols.length > 0 && r.symbols.every(x => x === "__" || x?.literal !== undefined)
  for (const [name, list] of byName) byName.set(name, [...list.filter(keywordOnly), ...list.filter(r => !keywordOnly(r))])

  function symbol(s: any, v: any, depth: number): Tok[] | null {
    if (typeof s === "string") return nonterminal(s, v, depth + 1)
    if (s.literal !== undefined) return [{ type: "literal", text: s.literal }]
    if (s.regex) return v === undefined || v === null ? null : [{ type: "text", text: textOf(v) }] // e.g. [a-z0-9]
    switch (s.type) {
      case "NL": return [NL]
      case "WS": return [WS]
      case "string": return typeof v === "string" ? [{ type: "string", text: quote(v) }] : null
      case "number": return v === undefined || v === null ? null : [{ type: "number", text: textOf(v) }]
      case "color": return v === undefined || v === null ? null : [{ type: "color", text: "#" + textOf(v).replace(/^#/, "") }]
      default: return v === undefined || v === null ? null : [{ type: s.type, text: textOf(v) }]
    }
  }

  function tryRule(r: Rule, v: any, depth: number): Tok[] | null {
    let children: any[] | false | undefined
    const pp = r.postprocess
    if (r.symbols.length === 0) return v === undefined ? [] : null // empty rules (e.g. generated EBNF helpers)
    if (pp) {
      if (!pp.encode) return null
      try { children = pp.encode(v) } catch { return null }
    } else {
      // no postprocessor: nearley's default value is the array of children. With no value at all this is a plain
      // keyword choice (like `_greenFlag -> "flag" | "green" __ "flag"`), so any alternative will do.
      children = v === undefined ? [] : Array.isArray(v) && v.length === r.symbols.length ? v : undefined
    }
    if (typeof children === "string") children = [children] // token rules (%number, %string) encode to the token text itself
    if (!children) return null
    // a menu word like `"space" {% id %}` only encodes the one value it stands for (no value = any alternative will do)
    if (pp && pp.name === "id" && r.symbols.length === 1 && r.symbols[0]?.literal !== undefined && children[0] !== undefined && textOf(children[0]) !== r.symbols[0].literal) return null
    const out: Tok[] = []
    for (let i = 0; i < r.symbols.length; i++) {
      const piece = symbol(r.symbols[i], children[i], depth)
      if (!piece) return null
      out.push(...piece)
    }
    return out
  }

  // (nonterminal, value) pairs currently being encoded. Meeting the same pair again means we went round a cycle
  // (e.g. n4 -> ... -> r_parens -> r_value -> n4 with the same number), which can only add useless parentheses.
  const active: { name: string; v: any }[] = []

  function nonterminal(name: string, v: any, depth: number): Tok[] | null {
    if (depth > MAX_DEPTH) return null
    if (name === "_") return []   // optional whitespace
    if (name === "__") return [WS]
    if (active.some(a => a.name === name && a.v === v)) return null
    active.push({ name, v })
    try {
      for (const r of byName.get(name) ?? []) {
        const out = tryRule(r, v, depth)
        if (out) return out
      }
      return null
    } finally {
      active.pop()
    }
  }

  return {
    /** Tokens for `value` as nonterminal `name`, or null. */
    tokens: (name: string, value: any) => nonterminal(name, value, 0),
    /** Can this statement be written in Tosh? */
    canEncode: (stmt: Block) => nonterminal("line", stmt, 0) !== null,
  }
}

const tokensToText = (toks: Tok[]) => toks.map(t => t.text).join("")

/** Re-indent generated text with the same block rules the editor uses. */
export function indentText(text: string): string {
  const lines = text.split("\n")
  const out: string[] = []
  let before = ""
  for (const raw of lines) {
    const line = raw.trim()
    const depth = line ? indentDepth(before, line) : 0
    const fixed = line ? "  ".repeat(depth) + line : ""
    out.push(fixed)
    before += raw.trim() + "\n"
  }
  return out.join("\n")
}

/** Encode scripts (each a list of blocks) to Tosh source. Statements that can't be written are dropped and reported. */
export function encodeScripts(rules: Rule[], scripts: Script[]): { text: string; dropped: string[] } {
  const enc = makeEncoder(rules)
  const dropped: string[] = []

  const fix = (stmt: Block): Block | null => {
    if (enc.canEncode(stmt)) return stmt
    // a C-block whose body contains an unwritable statement: repair the body, then retry
    const args = stmt.slice(1).map(a => (Array.isArray(a) && a.length && Array.isArray(a[0]) ? (a as Block[]).map(fix).filter((x): x is Block => !!x) : a))
    const repaired = [stmt[0], ...args.map(a => (Array.isArray(a) && a.length === 0 ? null : a))] as Block
    if (repaired !== stmt && enc.canEncode(repaired)) return repaired
    dropped.push(String(stmt[0]))
    return null
  }

  const parts: string[] = []
  for (const script of scripts) {
    const ok = script.map(fix).filter((b): b is Block => !!b)
    if (!ok.length) continue
    const toks = enc.tokens("script", ok)
    if (toks) parts.push(tokensToText(toks))
    else dropped.push("(a whole script)")
  }
  return { text: indentText(parts.join("\n\n")) + (parts.length ? "\n" : ""), dropped }
}
