import { Grammar, type CompiledRules } from "nearley"
import compiled from "./tosh.js"
import { CustomDef, paramsOf, scanDefines } from "./defs"

export interface Scope { vars: string[]; lists: string[] }

type Encoder = (v: any) => any[] | false
const withEncode = <F extends (...a: any[]) => any>(f: F, encode: Encoder) => Object.assign(f, { encode })

/**
 * The compiled rules plus rules generated from the project:
 *  - VariableName / ListName accept exactly the declared names (+ custom block parameters)
 *  - every `define` adds a statement rule for calling it
 * Every generated rule also carries an `encode` function, so the same rules can turn an AST back into text.
 */
export function buildRules(base: any[], scope: Scope, defs: CustomDef[]): any[] {
  const rules: any[] = base.filter(r => r.name !== "VariableName" && r.name !== "ListName")
  const params = [...new Set(defs.flatMap(d => paramsOf(d.parts)))]
  for (const n of new Set([...scope.vars, ...params]))
    rules.push({ name: "VariableName", symbols: [{ literal: n }], postprocess: withEncode(() => n, v => (v === n ? [] : false)) })
  for (const n of new Set(scope.lists))
    rules.push({ name: "ListName", symbols: [{ literal: n }], postprocess: withEncode(() => n, v => (v === n ? [] : false)) })

  for (const d of defs) {
    const symbols: any[] = []
    const argAt: number[] = []
    d.parts.forEach((p, i) => {
      if (i) symbols.push("__")
      if ("w" in p) symbols.push({ literal: p.w })
      else { argAt.push(symbols.length); symbols.push("sb") }
    })
    const decode = (data: any[]) => ["call", d.proccode, ...argAt.map(i => data[i])]
    const encode: Encoder = v => {
      if (!Array.isArray(v) || v[0] !== "call" || v[1] !== d.proccode) return false
      const children: any[] = new Array(symbols.length).fill(undefined)
      argAt.forEach((i, k) => (children[i] = v[k + 2]))
      return children
    }
    rules.push({ name: "block", symbols, postprocess: withEncode(decode, encode) })
  }
  return rules
}

let cache: { key: string; grammar: Grammar } | null = null

export function grammarFor(code: string, scope: Scope): Grammar {
  const defs: CustomDef[] = scanDefines(code)
  const key = JSON.stringify([scope, defs.map(d => d.proccode), defs.flatMap(d => paramsOf(d.parts))])
  if (cache?.key === key) return cache.grammar
  // @types/nearley wants Lexer.formatError(token, message), while @types/moo makes both optional
  const lexer = compiled.Lexer as unknown as CompiledRules["Lexer"]
  const grammar = Grammar.fromCompiled({ ...compiled, Lexer: lexer, ParserRules: buildRules(compiled.ParserRules as any[], scope, defs) })
  cache = { key, grammar }
  return grammar
}
