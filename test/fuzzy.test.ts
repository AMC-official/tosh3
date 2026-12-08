import { test } from "node:test"
import assert from "node:assert/strict"
import { fuzzyMatch } from "../src/search/fuzzy"

test("an exact prefix beats a scattered match", () => {
  const exact = fuzzyMatch("run", "Run project")
  const scattered = fuzzyMatch("rpt", "Run project")
  assert.ok(exact && scattered)
  assert.ok(exact.score > scattered.score)
})

test("matching is case-insensitive and returns the matched indices", () => {
  const m = fuzzyMatch("SP", "Stop project")
  assert.ok(m)
  assert.deepEqual(m.indices, [0, 3])
})

test("a query character that is missing returns null", () => {
  assert.equal(fuzzyMatch("zzz", "Run project"), null)
})

test("an empty query matches everything with a zero score", () => {
  assert.deepEqual(fuzzyMatch("   ", "Run project"), { score: 0, indices: [] })
})

test("word starts are preferred over letters inside a word", () => {
  const wordStart = fuzzyMatch("sp", "Show sprites")
  const inside = fuzzyMatch("sp", "Asleep")
  assert.ok(wordStart && inside)
  assert.deepEqual(wordStart.indices, [5, 6]) // the s and p of “sprites”
  assert.ok(wordStart.score > inside.score)
})
