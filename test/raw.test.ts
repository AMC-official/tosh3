import { test } from "node:test"
import assert from "node:assert/strict"
import { decompileTarget } from "../src/compiler/decompile"
import { mergeRaw } from "../src/compiler/sb3"

const blk = (opcode: string, extra: Record<string, any> = {}) => ({
  opcode, next: null, parent: null, inputs: {}, fields: {}, shadow: false, topLevel: false, ...extra,
})

test("a script Tosh can't express is kept verbatim instead of partially converted", () => {
  const blocks: Record<string, any> = {
    a: blk("event_whenflagclicked", { next: "b", topLevel: true }),
    b: blk("motion_movesteps", { parent: "a", inputs: { STEPS: [1, [4, "10"]] } }),
    c: blk("event_whenflagclicked", { next: "d", topLevel: true }),
    d: blk("made_up_block", { parent: "c" }),
  }
  const result = decompileTarget(blocks, new Map(), new Map())
  assert.deepEqual(result.preserved, ["c"])
  assert.equal(result.scripts.length, 1)
  assert.equal(result.scripts[0][0][0], "whenGreenFlag")
})

test("a kept custom block also keeps the scripts that call it", () => {
  const blocks: Record<string, any> = {
    def: blk("procedures_definition", { topLevel: true, inputs: { custom_block: [1, "proto"] }, next: "u" }),
    proto: { ...blk("procedures_prototype", { shadow: true, parent: "def" }), mutation: { proccode: "wiggle", argumentids: "[]", argumentnames: "[]" } },
    u: blk("made_up_block", { parent: "def" }),
    call: { ...blk("procedures_call", { topLevel: true }), mutation: { proccode: "wiggle", argumentids: "[]" } },
  }
  const result = decompileTarget(blocks, new Map(), new Map())
  assert.deepEqual(result.preserved.sort(), ["call", "def"])
  assert.deepEqual(result.scripts, [])
  assert.ok(result.notes.some(n => n.includes("kept custom block")))
})

test("mergeRaw rewrites ids and reuses variables, lists and broadcasts the text already defines", () => {
  const out: Record<string, any> = {}
  const vars = new Map([["score", "gv0"]])
  const lists = new Map([["items", "gl0"]])
  const broadcast = (name: string) => `bc_${name}`
  const variables: Record<string, any> = { gv0: ["score", 0] }
  const listDefs: Record<string, any> = { gl0: ["items", []] }
  mergeRaw(
    out,
    {
      blocks: {
        top: blk("makeymakey_whenMakeyKeyPressed", {
          topLevel: true, x: 20, y: 20,
          inputs: {
            KEY: [1, "menu"],
            BROADCAST_INPUT: [1, [11, "message", "oldBc"]],
          },
          fields: { VARIABLE: ["score", "oldScore"] },
        }),
        menu: blk("makeymakey_menu_KEY", { parent: "top", fields: { KEY: ["space", null] }, shadow: true }),
      },
      vars: { oldScore: ["score", 0], onlyRaw: ["hidden", 1] },
      lists: { oldItems: ["items", []] },
      broadcasts: { oldBc: "message" },
    },
    vars, lists, broadcast, variables, listDefs,
  )
  assert.ok(out["r_top"])
  assert.equal(out["r_top"].inputs.KEY[1], "r_menu")
  assert.equal(out["r_top"].inputs.BROADCAST_INPUT[1][2], "bc_message")
  assert.equal(out["r_top"].fields.VARIABLE[1], "gv0")
  assert.equal(out["r_menu"].parent, "r_top")
  assert.deepEqual(variables.onlyRaw, ["hidden", 1])
  assert.equal(listDefs.oldItems, undefined)
})
