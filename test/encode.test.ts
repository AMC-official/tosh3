import { test } from "node:test"
import assert from "node:assert/strict"
import { parseTosh } from "../src/lang/parse"
import { compileTarget } from "../src/compiler/astToScratch3"
import { decompileTarget } from "../src/compiler/decompile"
import { buildRules } from "../src/lang/dynamic-grammar"
import { encodeScripts } from "../src/lang/encode"
import compiled from "../src/lang/tosh.js"

const roundTrip = (code: string) => {
  const parsed = parseTosh(code, { vars: ["score"], lists: ["items"] })
  assert.ok(parsed.ok, parsed.ok ? "" : parsed.error)
  const vars = new Map([["score", "gv0"]])
  const lists = new Map([["items", "gl0"]])
  const compiledTarget = compileTarget(parsed.scripts, { vars, lists, broadcast: n => `bc_${n}` })
  const d = decompileTarget(compiledTarget.blocks, new Map([["gv0", "score"]]), new Map([["gl0", "items"]]))
  const enc = encodeScripts(buildRules(compiled.ParserRules as any[], { vars: ["score"], lists: ["items"] }, d.customs), d.scripts)
  return { d, enc, blocks: compiledTarget.blocks }
}

test("encodes variables, lists and contains back to text with no drops", () => {
  const { d, enc } = roundTrip(`when flag clicked
set score to 10
add 'a' to items
if 'hello' contains 'a'? then
  say 'yes'
end
`)
  assert.deepEqual(d.notes, [])
  assert.deepEqual(enc.dropped, [])
  assert.match(enc.text, /set score to 10/)
  assert.match(enc.text, /add "a" to items/)
  assert.match(enc.text, /contains/)
  assert.match(enc.text, /say "yes"/)
})

test("encodes a reporter used inside another reporter", () => {
  const { d, enc } = roundTrip(`when flag clicked
say (letter 1 of 'abc')
`)
  assert.deepEqual(d.notes, [])
  assert.deepEqual(enc.dropped, [])
  assert.match(enc.text, /letter 1 of/)
})

test("keeps the compiled block tree stable across two encode passes", () => {
  const first = roundTrip(`when flag clicked
repeat 3
  move 10 steps
end
`)
  const second = roundTrip(first.enc.text)
  assert.deepEqual(first.enc.dropped, [])
  assert.deepEqual(second.enc.dropped, [])
  assert.equal(second.enc.text.trim(), first.enc.text.trim())
})
