/**
 * Compiler round-trip tests: Tosh text -> Scratch 3 blocks -> Tosh text -> …
 *
 * Every fixture is compiled, decompiled back to Tosh and encoded to text, parsed again and compiled
 * again. The two block trees must be identical, and no step may quietly drop anything: the decompiler
 * must report no unsupported blocks and the encoder no dropped statements. A block the reverse
 * pipeline can't express therefore fails the suite even though the app would only log a warning.
 */
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { parseTosh } from "../src/lang/parse"
import { compileTarget } from "../src/compiler/astToScratch3"
import { decompileTarget } from "../src/compiler/decompile"
import { encodeScripts } from "../src/lang/encode"
import { buildRules } from "../src/lang/dynamic-grammar"
import { DATA, HATS, OPS } from "../src/compiler/blocks"
import compiled from "../src/lang/tosh.js"

type Json = Record<string, any>
interface Fixture { name: string; vars: string[]; lists: string[]; code: string }

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "..", "test", "fixtures")

/** `// scope: score, lives | items` (or `// scope: | items`): the names the fixture's code uses. */
function scopeOf(first: string): { vars: string[]; lists: string[] } {
  const m = /^\s*\/\/\s*scope:\s*(.*)$/.exec(first)
  assert.ok(m, `every fixture starts with a “// scope: vars | lists” line (got “${first}”)`)
  const [vars, lists = ""] = m![1].split("|")
  const names = (s: string) => s.split(",").map(x => x.trim()).filter(Boolean)
  return { vars: names(vars), lists: names(lists) }
}

function loadFixtures(): Fixture[] {
  return readdirSync(FIXTURES)
    .filter(f => f.endsWith(".tosh"))
    .sort()
    .map(file => {
      const code = readFileSync(join(FIXTURES, file), "utf8")
      const { vars, lists } = scopeOf(code.split("\n")[0])
      return { name: file.replace(/\.tosh$/, ""), vars, lists, code }
    })
}

/** One compilation context for a fixture: stable ids, so both passes can be compared. */
function context(fx: Fixture) {
  return {
    vars: new Map(fx.vars.map((n, i) => [n, `v${i}`] as const)),
    lists: new Map(fx.lists.map((n, i) => [n, `l${i}`] as const)),
    broadcast: (name: string) => `bc_${name}`,
  }
}

function compile(fx: Fixture, code: string): Json {
  const parsed = parseTosh(code, { vars: fx.vars, lists: fx.lists })
  if (!parsed.ok) assert.fail(`[${fx.name}] ${parsed.error}`)
  return compileTarget(parsed.scripts, context(fx)).blocks
}

/**
 * A block id in Scratch 3 is only an address, and the two compilers number blocks differently, so
 * compare a tree in which every id is resolved: top-level scripts in their source order, statements
 * following `next`, inputs resolved in place, and the fields and mutations that carry meaning.
 */
function canonicalize(blocks: Json): any[] {
  const mutation = (m: Json) => ({
    proccode: m.proccode ?? "",
    argumentids: m.argumentids ?? "",
    argumentnames: m.argumentnames ?? "",
    warp: m.warp ?? "",
    hasnext: m.hasnext ?? "",
  })
  const node = (id: string): any => {
    const b = blocks[id]
    if (!b) return ["missing", id]
    const fields: Record<string, string> = {}
    for (const k of Object.keys(b.fields ?? {}).sort()) fields[k] = String(b.fields[k]?.[0] ?? "")
    const inputs: Record<string, any> = {}
    for (const k of Object.keys(b.inputs ?? {}).sort()) inputs[k] = value(b.inputs[k])
    const out: any = [b.opcode, fields, inputs]
    if (b.mutation) out.push(mutation(b.mutation))
    return out
  }
  const value = (v: any): any => {
    if (typeof v === "string") return chain(v) // an input holding a reporter or a menu block
    if (!Array.isArray(v)) return v
    const [mode, first, extra] = v // [mode, primitive | block id, fallback shadow id?]
    const out: any[] = [mode]
    if (typeof first === "string") out.push(chain(first))
    else if (Array.isArray(first)) out.push([...first])
    else out.push(first)
    if (extra !== undefined) out.push(typeof extra === "string" ? chain(extra) : extra)
    return out
  }
  const chain = (id: string | null | undefined): any[] => {
    const out: any[] = []
    for (let cur = id || null; cur; cur = blocks[cur]?.next) out.push(node(cur))
    return out
  }
  return Object.entries(blocks)
    .filter(([, b]) => b.topLevel)
    .sort(([, a], [, b]) => (a.y ?? 0) - (b.y ?? 0) || (a.x ?? 0) - (b.x ?? 0))
    .map(([id]) => chain(id))
}

/** Every block selector a fixture's code uses, so the fixtures can cover the whole palette. */
function selectors(fx: Fixture): Set<string> {
  const parsed = parseTosh(fx.code, { vars: fx.vars, lists: fx.lists })
  if (!parsed.ok) assert.fail(`[${fx.name}] ${parsed.error}`)
  const out = new Set<string>()
  const statement = (b: any) => {
    if (!Array.isArray(b) || typeof b[0] !== "string") return
    out.add(b[0])
    for (const a of b.slice(1)) argument(a)
  }
  const argument = (a: any) => {
    if (!Array.isArray(a)) return
    if (typeof a[0] === "string") statement(a)
    else if (a.length && a[0] !== null && typeof a[0] === "object" && "value" in a[0]) return // a colour token
    else for (const x of a) argument(x)
  }
  for (const script of parsed.scripts) for (const b of script) statement(b)
  return out
}

const fixtures = loadFixtures()

for (const fx of fixtures) {
  test(`round trip: ${fx.name}`, () => {
    // 1. Tosh -> Scratch 3 blocks
    const first = compile(fx, fx.code)
    const blocks1 = Object.keys(first).length

    // 2. blocks -> Tosh AST -> Tosh text. Nothing may be reported as unsupported.
    const back = decompileTarget(first, context(fx).vars, context(fx).lists)
    assert.deepEqual(back.notes, [], `[${fx.name}] the decompiler could not express a block it was given`)
    const rules = buildRules(compiled.ParserRules as any[], { vars: fx.vars, lists: fx.lists }, back.customs)
    const encoded = encodeScripts(rules, back.scripts)
    assert.deepEqual(encoded.dropped, [], `[${fx.name}] the encoder could not write a statement`)
    assert.ok(encoded.text.trim(), `[${fx.name}] the round trip produced no Tosh text`)

    // 3. the encoded text parses and compiles back to exactly the same tree
    const second = compile(fx, encoded.text)
    assert.deepEqual(canonicalize(second), canonicalize(first),
      `[${fx.name}] the round trip changed the project; the Tosh it produced was:\n${encoded.text}`)
    assert.equal(Object.keys(second).length, blocks1, `[${fx.name}] the round trip changed the block count`)

    // 4. a second round trip is stable (encoding and decoding are proper inverses, not just one-way)
    const again = decompileTarget(second, context(fx).vars, context(fx).lists)
    assert.deepEqual(again.notes, [])
    const encoded2 = encodeScripts(buildRules(compiled.ParserRules as any[], { vars: fx.vars, lists: fx.lists }, again.customs), again.scripts)
    assert.equal(encoded2.text, encoded.text, `[${fx.name}] a second round trip changed the Tosh text`)
  })
}

test("the fixtures cover every block the compiler can emit", () => {
  const covered = new Set<string>()
  for (const fx of fixtures) for (const sel of selectors(fx)) covered.add(sel)
  const missing = [...Object.keys(OPS), ...Object.keys(HATS), ...Object.keys(DATA)].filter(sel => !covered.has(sel))
  assert.deepEqual([...new Set(missing)].sort(), [],
    "use each of these blocks in a fixture, so the round trip covers every block the compiler can emit")
})

test("a Scratch block Tosh can't express is reported, not silently dropped", () => {
  const blocks = {
    b1: { opcode: "made_up_block", next: null, parent: null, inputs: {}, fields: {}, topLevel: true, x: 20, y: 20 },
  }
  const back = decompileTarget(blocks, new Map(), new Map())
  assert.deepEqual(back.notes, ["unsupported block: made_up_block"])
  assert.deepEqual(back.scripts, [])
})

test("a statement Tosh can't write is reported, not silently dropped", () => {
  const rules = buildRules(compiled.ParserRules as any[], { vars: [], lists: [] }, [])
  const encoded = encodeScripts(rules, [[["not_a_block", 1]]] as any)
  assert.deepEqual(encoded.dropped, ["not_a_block"])
  assert.equal(encoded.text.trim(), "")
})
