import { test } from "node:test"
import assert from "node:assert/strict"
import { parseTosh } from "../src/lang/parse"

test("ambiguity pre-check ignores 'set x to' inside a string literal", () => {
  const src = "when green flag clicked\n  say \"set x to 5\"\n"
  const r = parseTosh(src, { vars: ["x"], lists: [] })
  // Should not be a whole-file ambiguity error just because of the string.
  assert.notEqual(r.ok, false)
})

test("ambiguity pre-check fires for genuine structural ambiguity", () => {
  const src = "when green flag clicked\n  set x to 1\n"
  const r = parseTosh(src, { vars: ["x"], lists: [] })
  assert.equal(r.ok, false)
})