import { test } from "node:test"
import assert from "node:assert/strict"
import { highlightLine } from "../src/editor/highlight"

const spans = (line: string, scope = { vars: [] as string[], lists: [] as string[], custom: [] as any[] }) =>
  highlightLine(line, scope).map(s => `${line.slice(s.from, s.to)}:${s.cls}`)

test("highlights a hat and its control keywords", () => {
  assert.deepEqual(spans("when flag clicked"), ["when:tosh-events", "flag:tosh-events", "clicked:tosh-events"])
  assert.deepEqual(spans("if 1 < 2 then"), ["if:tosh-control", "1:tosh-number", "<:tosh-operators", "2:tosh-number", "then:tosh-control"])
})

test("colors contains and its question mark as operators, even inside if", () => {
  const out = spans("if 'hello' contains 'a'? then")
  assert.ok(out.includes("contains:tosh-operators"), out.join(" "))
  assert.ok(out.includes("?:tosh-operators"), out.join(" "))
  assert.ok(!out.includes("contains:tosh-control"), out.join(" "))
  assert.ok(out.includes("'hello':tosh-string"))
})

test("colors variables, lists and custom-block headers from the scope", () => {
  const out = spans("set score to 10", { vars: ["score"], lists: [], custom: [] })
  assert.ok(out.includes("score:tosh-variable"), out.join(" "))
  assert.ok(out.includes("set:tosh-variable"), out.join(" "))
  const list = spans("add 'x' to items", { vars: [], lists: ["items"], custom: [] })
  assert.ok(list.includes("items:tosh-list"), list.join(" "))
  const def = spans("define wiggle (steps)", { vars: [], lists: [], custom: [{ parts: [{ w: "wiggle" }, { p: "steps" }], proccode: "wiggle %s" }] })
  assert.ok(def.includes("wiggle:tosh-custom"), def.join(" "))
  assert.ok(def.includes("steps:tosh-custom"), def.join(" "))
})

test("leaves strings and comments out of block coloring", () => {
  assert.deepEqual(spans("say 'when flag clicked'"), ["say:tosh-looks", "'when flag clicked':tosh-string"])
  assert.deepEqual(spans("// a note"), ["// a note:tosh-comment"])
})
