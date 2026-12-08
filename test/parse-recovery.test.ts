/**
 * Parser recovery: a syntax error on one line must not stop the rest of the target from compiling.
 * These tests check that the bad line is reported once and that every other script still compiles.
 */
import { test } from "node:test"
import assert from "node:assert/strict"
import { parseTosh } from "../src/lang/parse"
import { compileTarget } from "../src/compiler/astToScratch3"

const SCOPE = { vars: ["score"], lists: [] }
const ctx = () => ({ vars: new Map([["score", "v1"]]), lists: new Map<string, string>(), broadcast: () => "b1" })

const opcodes = (blocks: Record<string, any>) => Object.values(blocks).map(b => b.opcode)

test("a clean file reports no errors", () => {
  const r = parseTosh("when green flag clicked\n  set score to 1\n", SCOPE)
  assert.equal(r.ok, true)
  if (!r.ok) return
  assert.deepEqual(r.errors, [])
  assert.equal(r.scripts.length, 1)
})

test("a typo on one line leaves the other scripts compiling", () => {
  const src = [
    "when green flag clicked", // 1
    "  set score to 1", // 2
    "", // 3
    "when green flag clicked", // 4
    "  move ((", // 5  <- the typo
    "", // 6
    "when green flag clicked", // 7
    "  change score by 2", // 8
  ].join("\n")
  const r = parseTosh(src, SCOPE)
  assert.equal(r.ok, true)
  if (!r.ok) return
  assert.equal(r.errors.length, 1)
  assert.equal(r.errors[0].line, 5)
  assert.match(r.errors[0].message, /line 5/)

  const { blocks } = compileTarget(r.scripts, ctx())
  const ops = opcodes(blocks)
  assert.ok(ops.includes("data_setvariableto"), "the block before the typo still compiles")
  assert.ok(ops.includes("data_changevariableby"), "the block after the typo still compiles")
})

test("several bad lines are each reported, and good lines in the same script survive", () => {
  const src = [
    "when green flag clicked",
    "  set score to 1",
    "  move ((",
    "  change score by 2",
    "  say ((",
  ].join("\n")
  const r = parseTosh(src, SCOPE)
  assert.equal(r.ok, true)
  if (!r.ok) return
  assert.deepEqual(r.errors.map(e => e.line).sort(), [3, 5])
  const { blocks } = compileTarget(r.scripts, ctx())
  const ops = opcodes(blocks)
  assert.ok(ops.includes("data_setvariableto"))
  assert.ok(ops.includes("data_changevariableby"))
})

test("code in a comment-only line does not shift the reported line number", () => {
  const src = [
    "// a header comment", // 1 (dropped by normalize)
    "", // 2 (dropped: still padding)
    "when green flag clicked", // 3
    "  move ((", // 4
  ].join("\n")
  const r = parseTosh(src, SCOPE)
  assert.equal(r.ok, true)
  if (!r.ok) return
  assert.equal(r.errors.length, 1)
  assert.equal(r.errors[0].line, 4)
})
