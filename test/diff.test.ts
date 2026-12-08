import { test } from "node:test"
import assert from "node:assert/strict"
import { diffLines, diffStats, hunks, projectToText } from "../src/project/diff"

test("identical text yields only equal lines", () => {
  const d = diffLines("a\nb\nc", "a\nb\nc")
  assert.equal(d.length, 3)
  assert.ok(d.every(l => l.kind === "equal"))
})

test("added and removed lines are reported", () => {
  const d = diffLines("a\nb\nc", "a\nB\nc\nd")
  const stats = diffStats(d)
  assert.equal(stats.removed, 1)
  assert.equal(stats.added, 2)
})

test("empty inputs", () => {
  assert.deepEqual(diffLines("", ""), [])
  assert.equal(diffStats(diffLines("", "x")).added, 1)
})

test("hunks collapses long unchanged runs", () => {
  const a = Array.from({ length: 20 }, (_, i) => `line ${i}`).join("\n")
  const b = a.replace("line 5", "LINE 5")
  const h = hunks(diffLines(a, b), 2)
  assert.ok(h.some(l => l.skip && l.skip > 0))
})

test("projectToText includes sprite code", () => {
  const p = { targets: [{ isStage: true, name: "Stage", code: "when green flag clicked", vars: [], lists: [], costumes: [], sounds: [] }], globalVars: ["x"], globalLists: [] } as any
  const t = projectToText(p)
  assert.ok(t.includes("when green flag clicked"))
  assert.ok(t.includes("globals vars: x"))
})
