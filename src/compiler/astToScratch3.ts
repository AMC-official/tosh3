import type { Arg, Block, Script } from "../lang/ast"
import { paramsOf, procCode, type DefPart } from "../lang/defs"
import { DATA, HATS, NAMED_COLORS, OPS } from "./blocks"
import { keyOf } from "../lang/keys"

type Json = Record<string, any>
const isBlock = (v: unknown): v is Block => Array.isArray(v) && typeof v[0] === "string"

/** Moo tokens (from `{% id %}` menu rules) become their text; plain values pass through. */
const val = (v: any): string =>
  v === null || v === undefined ? "" : typeof v === "object" && !Array.isArray(v) && "value" in v ? String(v.value) : String(v)

function colorOf(v: any): string {
  if (Array.isArray(v) && v[0] && typeof v[0] === "object" && "value" in v[0]) {
    let h = String(v[0].value)
    if (h.length === 3) h = [...h].map(c => c + c).join("")
    return "#" + h
  }
  const s = val(v)
  return NAMED_COLORS[s] ?? (s.startsWith("#") ? s : "#000000")
}

/** Name -> id tables for one target (global variables are shared, locals shadow them). */
export interface Ctx {
  vars: Map<string, string>
  lists: Map<string, string>
  /** project-wide broadcast message name -> id */
  broadcast(name: string): string
}

const shadowBlock = (opcode: string, parent: string, fields: Json): Json => ({
  opcode, next: null, parent, inputs: {}, fields, shadow: true, topLevel: false,
})

/** Menu values Scratch stores in a particular case (keys and sequences are upper-case, micro:bit buttons mostly too). */
function normalizeMenu(op: string, s: string): string {
  if (op === "makeymakey_menu_KEY" || op === "makeymakey_menu_SEQUENCE") return s.toUpperCase()
  if (op === "microbit_menu_buttons") return s.toLowerCase() === "any" ? "any" : s.toUpperCase()
  return s
}

class Builder {
  blocks: Record<string, Json> = {}
  procs = new Map<string, string[]>() // proccode -> argument ids
  private n = 0
  private params: Set<string> | null = null
  constructor(private ctx: Ctx) {}
  private id = () => "b" + ++this.n

  private ref(kind: "var" | "list", name: unknown): [string, string] {
    const map = kind === "var" ? this.ctx.vars : this.ctx.lists
    const id = map.get(val(name))
    if (!id) {
      // ✅ Graceful fallback: create a synthetic ID and flag it (or rely on editor error highlighting)
      const fallbackId = `fallback_${kind}_${Date.now()}`
      map.set(val(name), fallbackId)
      // TODO: Push to editor error state: `Unknown ${kind} "${val(name)}"`
      return [val(name), fallbackId]
    }
    return [val(name), id]
  }

  /** Register `define`s first so calls can appear before their definition. */
  prescan(scripts: Script[]) {
    for (const s of scripts) {
      for (const b of s) {
        if (b[0] === "define") {
          const parts = b[1] as DefPart[]
          const code = procCode(parts)
          if (this.procs.has(code)) {
            // ✅ Prevent silent overwrite; could also push to a warnings array
            console.warn(`[Tosh3 Compiler] Duplicate custom block definition ignored: "${code}"`)
            continue
          }
          this.procs.set(code, paramsOf(parts).map(() => "a" + ++this.n))
        }
      }
    }
  }

  stack(list: Block[] | null | undefined, parent: string | null): string | null {
    if (!Array.isArray(list) || !list.length) return null
    let first: string | null = null
    let prev: string | null = null
    for (const b of list) {
      // Parser recovery leaves `["error", message, line]` nodes where a line could not be parsed:
      // skip them so the valid blocks around them still compile.
      if (!isBlock(b) || b[0] === "error") continue
      const id = this.block(b, prev ?? parent)
      if (!first) first = id
      if (prev) this.blocks[prev].next = id
      prev = id
    }
    return first
  }

  /** Apply one `[name, kind]` argument spec to a block. */
  private arg(blk: Json, id: string, name: string, kind: string, v: Arg) {
    if (kind === "m") {
      const first = this.stack(v as Block[] | null, id)
      if (first) blk.inputs[name] = [2, first]
    } else if (kind.startsWith("M:")) {
      const [, op, field] = kind.split(":")
      blk.inputs[name] = this.menu(v, op, field, id)
    } else if (kind === "BC") {
      blk.inputs[name] = this.menu(v, "event_broadcast_menu", "BROADCAST_OPTION", id, x => [x, this.ctx.broadcast(x)])
    } else if (kind === "BCF") {
      const nm = val(v)
      blk.fields[name] = [nm, this.ctx.broadcast(nm)]
    } else if (kind === "N") {
      const nid = this.id()
      if (isBlock(v)) {
        this.blocks[nid] = shadowBlock("note", id, { NOTE: ["60", null] })
        blk.inputs[name] = [3, this.block(v, id), nid]
      } else {
        this.blocks[nid] = shadowBlock("note", id, { NOTE: [val(v) || "60", null] })
        blk.inputs[name] = [1, nid]
      }
    } else if (kind === "C") {
      blk.inputs[name] = isBlock(v) ? [3, this.block(v, id), [9, "#000000"]] : [1, [9, colorOf(v)]]
    } else if (kind === "MATRIX") {
      const sid = this.id()
      this.blocks[sid] = shadowBlock("matrix", id, { MATRIX: [val(v), null] })
      blk.inputs[name] = isBlock(v) ? [3, this.block(v, id), sid] : [1, sid]
    } else if (kind.startsWith("FU:")) {
      blk.fields[kind.slice(3)] = [val(v).toUpperCase().replace(/ /g, ""), null]
    } else if (kind.startsWith("F:KEY_OPTION")) {
      // key hats store the Scratch key name, not the word you typed
      blk.fields[kind.slice(2)] = [keyOf(val(v)), null]
    } else if (kind.startsWith("F:")) {
      blk.fields[kind.slice(2)] = [val(v), null]
    } else {
      const inp = this.input(v, kind as "n" | "s" | "b", id)
      if (inp) blk.inputs[name] = inp
    }
  }

  block(b: Block, parent: string | null): string {
    const [sel, ...args] = b
    const id = this.id()
    const blk: Json = { opcode: "", next: null, parent, inputs: {}, fields: {}, shadow: false, topLevel: false }
    this.blocks[id] = blk

    if (sel === "define") {
      const parts = args[0] as DefPart[] ?? []
      const code = procCode(parts)
      const names = paramsOf(parts)
      const ids = this.procs.get(code)!
      const proto = this.id()
      const protoBlk = shadowBlock("procedures_prototype", id, {})
      protoBlk.mutation = {
        tagName: "mutation", children: [], proccode: code, argumentids: JSON.stringify(ids),
        argumentnames: JSON.stringify(names), argumentdefaults: JSON.stringify(names.map(() => "")), warp: "false",
      }
      names.forEach((nm, i) => {
        const rid = this.id()
        this.blocks[rid] = shadowBlock("argument_reporter_string_number", proto, { VALUE: [nm, null] })
        protoBlk.inputs[ids[i]] = [1, rid]
      })
      this.blocks[proto] = protoBlk
      blk.opcode = "procedures_definition"
      blk.inputs.custom_block = [1, proto]
      const saved = this.params
      this.params = new Set(names)
      const first = this.stack((args[1] ?? null) as Block[] | null, id)
      this.params = saved
      if (first) blk.next = first
    } else if (sel === "call") {
      const code = String(args[0])
      const ids = this.procs.get(code)
      if (!ids) throw new Error(`Unknown custom block "${code}"`)
      blk.opcode = "procedures_call"
      blk.mutation = { tagName: "mutation", children: [], proccode: code, argumentids: JSON.stringify(ids), warp: "false" }
      ids.forEach((aid, i) => {
        const inp = this.input(args[i + 1], "s", id)
        if (inp) blk.inputs[aid] = inp
      })
    } else if (sel === "readVariable" && this.params?.has(val(args[0]))) {
      blk.opcode = "argument_reporter_string_number"
      blk.fields.VALUE = [val(args[0]), null]
    } else if (DATA[sel]) {
      const spec = DATA[sel]
      blk.opcode = spec.op
      for (const [field, idx, kind] of spec.fields) blk.fields[field] = this.ref(kind, args[idx])
      for (const [name, idx, kind] of spec.inputs) {
        const inp = this.input(args[idx], kind, id)
        if (inp) blk.inputs[name] = inp
      }
    } else if (HATS[sel]) {
      blk.opcode = HATS[sel].op
      HATS[sel].args.forEach(([name, kind], i) => this.arg(blk, id, name, kind, args[i]))
    } else if (sel === "keyPressed:") {
      blk.opcode = "sensing_keypressed"
      const menu = this.id()
      this.blocks[menu] = shadowBlock("sensing_keyoptions", id, { KEY_OPTION: [keyOf(val(args[0])) || "space", null] })
      blk.inputs.KEY_OPTION = [1, menu]
    } else if (sel === "stopScripts") {
      const opt = val(args[0]) || "all"
      blk.opcode = "control_stop"
      blk.fields.STOP_OPTION = [opt, null]
      blk.mutation = { tagName: "mutation", children: [], hasnext: String(opt === "other scripts in sprite") }
    } else if (sel === "senseVideoMotion" || sel === "setVideoState") {
      const spec = OPS[sel]
      blk.opcode = spec.op
      spec.args.forEach(([name, kind], i) => {
        const v = args[i]
        const fixed = val(v) === "_stage_" ? "stage" : v // grammar's "_stage_" is "stage" for video
        this.arg(blk, id, name, kind, fixed)
      })
    } else {
      const spec = OPS[sel]
      if (!spec) throw new Error(`Block not supported yet: "${sel}"`)
      blk.opcode = spec.op
      spec.args.forEach(([name, kind], i) => this.arg(blk, id, name, kind, args[i]))
      for (const x of spec.extra ?? []) {
        if ("field" in x) blk.fields[x.field] = [x.value, null]
        else blk.inputs[x.menu.input] = this.menu(x.menu.value, x.menu.op, x.menu.field, id)
      }
    }
    return id
  }

  private menu(v: Arg, op: string, field: string, parent: string, fieldValue?: (s: string) => [string, string | null]): any[] {
    const mid = this.id()
    const fv = (s: string): [string, string | null] => (fieldValue ? fieldValue(s) : [normalizeMenu(op, s), null])
    if (isBlock(v)) {
      this.blocks[mid] = shadowBlock(op, parent, { [field]: fv("") })
      return [3, this.block(v, parent), mid]
    }
    this.blocks[mid] = shadowBlock(op, parent, { [field]: fv(val(v)) })
    return [1, mid]
  }

  private input(v: Arg, kind: "n" | "s" | "b", parent: string): any[] | null {
    if (isBlock(v)) {
      const child = this.block(v, parent)
      return kind === "b" ? [2, child] : [3, child, kind === "n" ? [4, "0"] : [10, ""]]
    }
    if (kind === "b") return null // empty <> slot
    if (v === null || v === undefined || Array.isArray(v)) return [1, kind === "n" ? [4, ""] : [10, ""]]
    return [1, kind === "n" ? [4, val(v)] : [10, val(v)]]
  }
}

const EXTENSION_PREFIXES = ["pen", "music", "videoSensing", "translate", "text2speech", "makeymakey", "microbit"]

/** Compile one target's scripts to its sb3 `blocks` object, plus the extensions it needs. */
export function compileTarget(scripts: Script[], ctx: Ctx): { blocks: Record<string, Json>; extensions: Set<string> } {
  const b = new Builder(ctx)
  b.prescan(scripts)
  scripts.forEach((s, i) => {
    const first = b.stack(s, null)
    if (first) Object.assign(b.blocks[first], { topLevel: true, x: 20, y: 20 + i * 300 })
  })
  const extensions = new Set<string>()
  for (const blk of Object.values(b.blocks)) {
    const prefix = String(blk.opcode).split("_")[0]
    if (EXTENSION_PREFIXES.includes(prefix)) extensions.add(prefix)
  }
  return { blocks: b.blocks, extensions }
}
