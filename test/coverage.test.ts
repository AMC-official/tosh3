import { test } from "node:test"
import assert from "node:assert/strict"
import { coverage, KNOWN_GAPS, SCRATCH3_OPCODES, SUPPORTED_OPCODES } from "../src/compiler/coverage"

test("every Scratch 3 reference opcode is supported or a documented gap", () => {
  const { missing } = coverage()
  assert.deepEqual(missing, [], `Unsupported Scratch blocks: ${missing.join(", ")}`)
})

test("every supported opcode exists in the Scratch 3 reference list", () => {
  const { stale } = coverage()
  assert.deepEqual(stale, [], `Compiler emits opcodes missing from the reference list: ${stale.join(", ")}`)
})

test("a block is never both supported and a known gap", () => {
  const { wrong } = coverage()
  assert.deepEqual(wrong, [], `These gaps are actually supported: ${wrong.join(", ")}`)
  for (const op of Object.keys(KNOWN_GAPS)) assert.ok(SCRATCH3_OPCODES[op], `gap ${op} is not a Scratch block`)
})
