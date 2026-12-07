import { test } from "node:test"
import assert from "node:assert/strict"
import { decompileTarget } from "../src/compiler/decompile"

const blk = (opcode: string, extra: Record<string, any> = {}) => ({
  opcode, next: null, parent: null, inputs: {}, fields: {}, shadow: false, topLevel: false, ...extra,
})

test("decompiles contains inside an if condition", () => {
  const blocks: Record<string, any> = {
    t: blk("event_whenflagclicked", { next: "i", topLevel: true }),
    i: blk("control_if", {
      parent: "t",
      inputs: { CONDITION: [2, "c"], SUBSTACK: [2, "s"] },
    }),
    c: blk("operator_contains", { parent: "i", inputs: { STRING1: [1, [10, "hello"]], STRING2: [1, [10, "a"]] } }),
    s: blk("looks_say", { parent: "i", inputs: { MESSAGE: [1, [10, "yes"]] } }),
  }
  const d = decompileTarget(blocks, new Map(), new Map())
  assert.deepEqual(d.notes, [])
  assert.deepEqual(d.scripts, [[["whenGreenFlag"], ["doIf", ["contains", "hello", "a"], [["say:", "yes"]]]]])
})

test("decompiles data blocks and keeps a separate unsupported script verbatim", () => {
  const blocks: Record<string, any> = {
    t: blk("event_whenflagclicked", { next: "v", topLevel: true }),
    v: blk("data_setvariableto", {
      parent: "t",
      fields: { VARIABLE: ["score", "gv0"] },
      inputs: { VALUE: [1, [10, "7"]] },
    }),
    u: blk("made_up_block", { parent: null, topLevel: true }),
  }
  const d = decompileTarget(blocks, new Map([["gv0", "score"]]), new Map())
  assert.deepEqual(d.scripts, [[["whenGreenFlag"], ["setVar:to:", "score", 7]]])
  assert.deepEqual(d.preserved, ["u"])
  assert.deepEqual(d.notes, ["unsupported block: made_up_block"])
})
