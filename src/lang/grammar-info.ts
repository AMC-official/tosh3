/**
 * Facts derived from the compiled Nearley grammar: one pattern per Scratch block rule
 * (its literal words, the category, and an insertable template). Used by both the
 * highlighter and autocomplete, so they always agree with the real grammar.
 * (Stock nearley discards derivation trees, so this works from the rules instead.)
 */
import grammar from "./tosh.js"
import { blockInfo } from "./scratch-blocks"

export interface Item { lit?: string; gap?: boolean; nt?: string }
export interface Pattern {
  cat: string
  items: Item[]
  tpl: string
  mouth: boolean
  elseMouth: boolean
  statement: boolean // can start a line (rule is `block` or `hat`)
}

const rules: any[] = grammar.ParserRules
const isLit = (s: any) => typeof s === "object" && s !== null && "literal" in s

const byName = new Map<string, any[]>()
for (const r of rules) {
  if (!byName.has(r.name)) byName.set(r.name, [])
  byName.get(r.name)!.push(r)
}

function categoryOf(rule: any): string | null {
  const sel = rule.postprocess?.selector
  if (!sel) return null
  try { return blockInfo([sel]).category } catch { return null }
}

function placeholder(name: string, depth: number): string {
  if (name === "VariableName") return "@var" // replaced with real names by autocomplete
  if (name === "ListName") return "@list"
  if (/^n\d?$/.test(name)) return "10"
  if (/^(s|s0|s2|sb|jpart)$/.test(name)) return "'hello'"
  if (/^b\d?$/.test(name)) return "<>"
  if (name === "c" || name === "c0") return "red"
  if (depth > 2) return "_"
  for (const r of byName.get(name) ?? []) {
    const s = expand(r.symbols, depth + 1)
    if (s !== null) return s
  }
  return "_"
}

function expand(symbols: any[], depth: number): string | null {
  let out = ""
  for (const sym of symbols) {
    if (isLit(sym)) out += sym.literal
    else if (typeof sym === "string") {
      if (sym === "_" || sym === "mouth" || sym === "elsemouth") continue
      out += sym === "__" ? " " : placeholder(sym, depth)
    } else return null
  }
  return out
}

export const patterns: Pattern[] = []
for (const r of rules) {
  const cat = categoryOf(r)
  const syms: any[] = r.symbols
  if (!cat || !isLit(syms[0])) continue
  const items: Item[] = []
  let mouth = false, elseMouth = false
  for (const s of syms) {
    if (isLit(s)) items.push({ lit: s.literal })
    else if (typeof s === "string") {
      if (s === "_" || s === "__") continue
      if (s === "mouth") { mouth = true; continue }
      if (s === "elsemouth") { elseMouth = true; continue }
      if (!items.length || !items[items.length - 1].gap) items.push({ gap: true, nt: s })
    }
  }
  while (items.length && items[items.length - 1].gap) items.pop() // trailing gaps carry no info
  const tpl = expand(syms, 0)
  if (tpl === null) continue
  patterns.push({ cat, items, tpl: tpl.trim(), mouth, elseMouth, statement: r.name === "block" || r.name === "hat" })
}

export const byFirst = new Map<string, Pattern[]>()
for (const p of patterns) {
  const k = p.items[0].lit!
  if (!byFirst.has(k)) byFirst.set(k, [])
  byFirst.get(k)!.push(p)
}
