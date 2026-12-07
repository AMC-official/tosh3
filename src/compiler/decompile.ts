/**
 * Scratch 3 blocks -> Tosh AST (the inverse of astToScratch3.ts). The AST is then written as text by lang/encode.ts.
 * Works from the same tables as the compiler, so the two stay in step.
 */
import type { Arg, Block, Script } from "../lang/ast"
import { procCode, type CustomDef, type DefPart } from "../lang/defs"
import { DATA, HATS, OPS, type DataSpec, type HatSpec, type OpSpec } from "./blocks"


  // Set of all reserved block keywords for O(1) collision detection in sanitizeIdent
  const RESERVED_WORDS = new Set([
    ...Object.keys(OPS),
    ...Object.keys(HATS),
    ...Object.keys(DATA),
    "x", "y", "end", "else", "define", "if", "then", "repeat", "forever"
  ])
type Json = Record<string, any>

export const sanitizeWord = (w: string): string => {
  const s = w.replace(/[^\w'.,:-]/g, "_")
  return /^[A-Za-z_]/.test(s) ? s : "_" + s
}
export const sanitizeIdent = (n: string): string => {
  let s = n.replace(/[^A-Za-z0-9_]/g, "_")
  
  // ✅ Dynamic collision check instead of hardcoded 'x'/'y'
  if (RESERVED_WORDS.has(s)) s = s + "_"
  
  return /^[A-Za-z_]/.test(s) ? s : "v_" + s
}

const opsByCode = new Map<string, [string, OpSpec][]>()
for (const [sel, spec] of Object.entries(OPS)) {
  const list = opsByCode.get(spec.op)
  if (list) list.push([sel, spec])
  else opsByCode.set(spec.op, [[sel, spec]])
}
const dataByCode = new Map<string, [string, DataSpec]>(Object.entries(DATA).map(([sel, d]) => [d.op, [sel, d]]))
const hatsByCode = new Map<string, [string, HatSpec]>(Object.entries(HATS).map(([sel, h]) => [h.op, [sel, h]]))

interface ProcInfo { parts: DefPart[]; code: string; params: Map<string, string> /* original arg name -> Tosh name */ }

export interface DecompileResult { scripts: Script[]; customs: CustomDef[]; notes: string[]; preserved: string[] }

/** Run once, then again with kept custom blocks blocked, so their callers are kept too. */
function settle(blocks: Json, varNames: Map<string, string>, listNames: Map<string, string>): { d: Decompiler; run: ReturnType<Decompiler["scripts"]> } {
  let blocked = new Set<string>()
  let d = new Decompiler(blocks, varNames, listNames)
  let run = d.scripts()
  for (let i = 0; i < 4 && run.blocked.size > blocked.size; i++) {
    blocked = new Set([...blocked, ...run.blocked])
    d = new Decompiler(blocks, varNames, listNames)
    d.blockedProcs = blocked
    run = d.scripts()
  }
  return { d, run }
}

class Decompiler {
  notes: string[] = []
  /** incremented for every block a script loses, so the whole top-level script can be passed through */
  private dropped = 0
  private procs = new Map<string, ProcInfo>() // original proccode -> info
  /** custom blocks kept verbatim; calls to them are passed through with the scripts that call them */
  blockedProcs = new Set<string>()
  private params: Map<string, string> | null = null
  private visiting = new Set<string>()

  constructor(private blocks: Json, private varNames: Map<string, string>, private listNames: Map<string, string>) {
    const taken = new Set<string>()
    for (const b of Object.values(blocks)) {
      if (b.opcode !== "procedures_definition") continue
      const proto = blocks[b.inputs?.custom_block?.[1]]
      const m = proto?.mutation
      if (!m) continue
      const argNames: string[] = safeJson(m.argumentnames)
      const parts: DefPart[] = []
      const params = new Map<string, string>()
      let k = 0
      for (const tok of String(m.proccode).split(" ")) {
        if (/^%[sbn]$/.test(tok)) {
          const orig = String(argNames[k++] ?? `arg${k}`)
          let name = sanitizeIdent(orig)
          while (parts.some(p => "p" in p && p.p === name)) name += "_"
          params.set(orig, name)
          parts.push({ p: name })
        } else if (tok) parts.push({ w: sanitizeWord(tok) })
      }
      if (!parts.length || !("w" in parts[0])) parts.unshift({ w: "block" })
      let info = { parts, code: procCode(parts), params }
      let n = 2
      while (taken.has(info.code)) { // two different custom blocks that sanitise to the same words
        const renamed = [{ w: (parts[0] as { w: string }).w + n++ }, ...parts.slice(1)]
        info = { parts: renamed, code: procCode(renamed), params }
      }
      taken.add(info.code)
      this.procs.set(String(m.proccode), info)
    }
  }

  customs(): CustomDef[] {
    return [...this.procs.values()].map(i => ({ parts: i.parts, proccode: i.code }))
  }

  private note(msg: string) {
    this.notes.push(msg)
    this.dropped++
  }

  // ---- reading inputs
  private fieldVal(b: Json, name: string): string {
    return String(b.fields?.[name]?.[0] ?? "")
  }
  private fieldUpper(b: Json, name: string): string {
    const v = this.fieldVal(b, name).toLowerCase()
    // The compiler upper-cased these menu values and removed their spaces; put them back as words.
    if (v === "dayofweek") return "day of week"
    if (v === "videomotion") return "video motion"
    return v
  }
  private varName(id: unknown, fallback: unknown): string {
    return this.varNames.get(String(id)) ?? sanitizeIdent(String(fallback ?? "var"))
  }
  private listName(id: unknown, fallback: unknown): string {
    return this.listNames.get(String(id)) ?? sanitizeIdent(String(fallback ?? "list"))
  }

  private primitive(p: any[], kind: "n" | "s"): Arg {
    const [t, v, id] = p
    if (t === 12) return ["readVariable", this.varName(id, v)]
    if (t === 13) { this.note(`a whole list used as a value (“${v}”) isn't supported`); return kind === "n" ? 0 : "" }
    if (kind === "n" && typeof v === "string" && ["last", "all", "random"].includes(v.toLowerCase())) return v.toLowerCase() // list indexes
    if (t >= 4 && t <= 8) {
      const n = Number(v)
      if (v !== "" && Number.isFinite(n)) return n
      return kind === "n" ? 0 : String(v ?? "")
    }
    if (kind === "n") return Number.isFinite(Number(v)) && v !== "" ? Number(v) : 0
    const str = String(v ?? "")
    return str !== "" && String(Number(str)) === str ? Number(str) : str // "0" and 0 are the same to Scratch; write the plain number
  }

  private valueInput(b: Json, name: string, kind: "n" | "s"): Arg {
    const inp = b.inputs?.[name]
    if (!inp) return kind === "n" ? 0 : ""
    const a = inp[1]
    if (typeof a === "string") return this.expr(a, kind)
    if (Array.isArray(a)) return this.primitive(a, kind)
    return kind === "n" ? 0 : ""
  }

  private boolInput(b: Json, name: string): Arg {
    const a = b.inputs?.[name]?.[1]
    if (typeof a === "string") {
      const e = this.block(a)
      return e ?? false
    }
    return false // an empty <> slot
  }

  private menuInput(b: Json, name: string, field: string): Arg {
    const inp = b.inputs?.[name]
    if (!inp) return ""
    const [mode, a] = inp
    if (Array.isArray(a)) return String(a[1] ?? "") // real Scratch stores broadcast messages as a primitive: [11, name, id]
    if (typeof a !== "string") return ""
    if (mode === 1 || this.blocks[a]?.shadow) return String(this.blocks[a]?.fields?.[field]?.[0] ?? "")
    return this.expr(a, "s") // a reporter dropped on top of the menu
  }

  private colorInput(b: Json, name: string): Arg {
    const inp = b.inputs?.[name]
    const a = inp?.[1]
    if (typeof a === "string") return this.expr(a, "s")
    if (Array.isArray(a) && a[0] === 9) return [String(a[1]).replace(/^#/, "").toLowerCase()]
    return ["000000"]
  }

  private noteInput(b: Json, name: string): Arg {
    const inp = b.inputs?.[name]
    if (!inp) return 60
    const [mode, a] = inp
    if (typeof a === "string" && (mode === 1 || this.blocks[a]?.shadow)) return Number(this.blocks[a]?.fields?.NOTE?.[0] ?? 60) || 60
    return typeof a === "string" ? this.expr(a, "n") : 60
  }

  private mouth(b: Json, name: string): Arg {
    const first = b.inputs?.[name]?.[1]
    if (typeof first !== "string") return null
    const list = this.stack(first)
    return list.length ? list : null
  }

  private expr(id: string, kind: "n" | "s"): Arg {
    return this.block(id) ?? (kind === "n" ? 0 : "")
  }

  private argOf(b: Json, name: string, kind: string): Arg {
    if (kind === "m") return this.mouth(b, name)
    if (kind.startsWith("M:")) {
      const [, op, field] = kind.split(":")
      const v = this.menuInput(b, name, field)
      if (typeof v === "string") {
        if (op === "videoSensing_menu_SUBJECT" && v === "stage") return "_stage_" // the compiler turned `_stage_` into `stage`
        if (op.startsWith("music_menu_") && v !== "" && Number.isFinite(Number(v))) return Number(v)
      }
      return v
    }
    if (kind === "BC") return this.menuInput(b, name, "BROADCAST_OPTION")
    if (kind === "BCF") return this.fieldVal(b, "BROADCAST_OPTION")
    if (kind === "N") return this.noteInput(b, name)
    if (kind === "C") return this.colorInput(b, name)
    if (kind === "MATRIX") return this.menuInput(b, name, "MATRIX")
    if (kind.startsWith("FU:")) return this.fieldUpper(b, kind.slice(3))
    // key hats store the key upper-cased ("UP ARROW"); the source spells it lower case
    if (kind === "F:KEY_OPTION") return this.fieldVal(b, kind.slice(2)).toLowerCase()
    if (kind.startsWith("F:")) return this.fieldVal(b, kind.slice(2))
    if (kind === "b") return this.boolInput(b, name)
    return this.valueInput(b, name, kind === "n" ? "n" : "s")
  }

  /** Among the selectors that share an opcode, pick the one whose constant fields/menus match this block. */
  private pick(b: Json): [string, OpSpec] | null {
    for (const c of opsByCode.get(b.opcode) ?? []) {
      const ok = (c[1].extra ?? []).every(x => {
        if ("field" in x) return b.fields?.[x.field]?.[0] === x.value
        const mid = b.inputs?.[x.menu.input]?.[1]
        return typeof mid === "string" && this.blocks[mid]?.fields?.[x.menu.field]?.[0] === x.menu.value
      })
      if (ok) return c
    }
    return null
  }

  /** One block (statement or reporter) as an AST node, or null if it can't be expressed. */
  block(id: string): Block | null {
    const b = this.blocks[id]
    if (!b) return null
    const op: string = b.opcode

    if (op === "procedures_call") {
      const proccode = String(b.mutation?.proccode)
      if (this.blockedProcs.has(proccode)) { this.note(`call to the kept custom block “${proccode}”`); return null }
      const info = this.procs.get(proccode)
      if (!info) { this.note(`call to an undefined custom block “${proccode}”`); return null }
      const ids: string[] = safeJson(b.mutation?.argumentids)
      return ["call", info.code, ...ids.map(aid => {
        const a = b.inputs?.[aid]?.[1]
        return a !== undefined && b.inputs?.[aid]?.[0] === 2 ? (this.block(a) ?? false) : this.valueInput(b, aid, "s")
      })]
    }
    if (op === "argument_reporter_string_number" || op === "argument_reporter_boolean") {
      const orig = this.fieldVal(b, "VALUE")
      return ["readVariable", this.params?.get(orig) ?? sanitizeIdent(orig)]
    }
    if (op === "sensing_keypressed") return ["keyPressed:", this.menuInput(b, "KEY_OPTION", "KEY_OPTION")]
    if (op === "control_stop") return ["stopScripts", this.fieldVal(b, "STOP_OPTION") || "all"]

    const data = dataByCode.get(op)
    if (data) {
      const [sel, spec] = data
      const args: Arg[] = []
      for (const [field, idx, kind] of spec.fields) {
        const f = b.fields?.[field]
        args[idx] = kind === "var" ? this.varName(f?.[1], f?.[0]) : this.listName(f?.[1], f?.[0])
      }
      for (const [name, idx, kind] of spec.inputs) args[idx] = this.valueInput(b, name, kind)
      return [sel, ...args]
    }
    const hat = hatsByCode.get(op)
    if (hat) return [hat[0], ...hat[1].args.map(([name, kind]) => this.argOf(b, name, kind))]

    const found = this.pick(b)
    if (!found) { this.note(`unsupported block: ${op}`); return null }
    const [sel, spec] = found
    return [sel, ...spec.args.map(([name, kind]) => this.argOf(b, name, kind))]
  }

  /** A chain of statements starting at `id` (following `next`). */
  stack(id: string | null | undefined): Block[] {
    const out: Block[] = []
    for (let cur = id; cur; cur = this.blocks[cur]?.next) {
      if (this.visiting.has(cur)) break // malformed project (loop); don't hang
      this.visiting.add(cur)
      const s = this.block(cur)
      if (s) out.push(s)
    }
    return out
  }

  scripts(): { scripts: Script[]; preserved: string[]; blocked: Set<string> } {
    const tops = Object.entries(this.blocks)
      .filter(([, b]) => b.topLevel)
      .sort(([, a], [, b]) => (a.y ?? 0) - (b.y ?? 0) || (a.x ?? 0) - (b.x ?? 0))
    const out: Script[] = []
    const preserved: string[] = []
    const blocked = new Set<string>()
    for (const [id, b] of tops) {
      const before = this.dropped
      if (b.opcode === "procedures_definition") {
        const proto = this.blocks[b.inputs?.custom_block?.[1]]
        const proccode = String(proto?.mutation?.proccode)
        const info = this.procs.get(proccode)
        if (!info) { preserved.push(id); blocked.add(proccode); continue }
        this.params = info.params
        const body = this.stack(b.next)
        this.params = null
        if (this.dropped > before) { preserved.push(id); blocked.add(proccode); continue }
        out.push([["define", info.parts, body.length ? body : null]])
      } else {
        const s = this.stack(id)
        if (this.dropped > before) { preserved.push(id); continue }
        if (s.length) out.push(s)
      }
    }
    return { scripts: out, preserved, blocked }
  }
}

function safeJson(s: unknown): any[] {
  try { const v = JSON.parse(String(s ?? "[]")); return Array.isArray(v) ? v : [] } catch { return [] }
}

/** `varNames` / `listNames` map Scratch variable ids to the (valid, unique) Tosh names. */
export function decompileTarget(blocks: Json, varNames: Map<string, string>, listNames: Map<string, string>): DecompileResult {
  const { d, run } = settle(blocks, varNames, listNames)
  return { scripts: run.scripts, customs: d.customs(), notes: [...new Set(d.notes)], preserved: run.preserved }
}
