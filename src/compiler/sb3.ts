import JSZip from "jszip"
import { parseTosh } from "../lang/parse"
import { compileTarget } from "./astToScratch3"
import { dataUrlBytes, hash32 } from "../project/assets"
import type { Project, RawScripts, Target } from "../project/model"

export type BuildResult =
  | { ok: true; buffer: ArrayBuffer }
  | { ok: false; error: string; cancelled?: boolean }

/** A job can be stopped between targets: the worker flips this when a newer compile replaces it. */
export interface AbortFlag { readonly aborted: boolean }

const FALLBACK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"/>`
const RAW_EXTENSION_PREFIXES = new Set(["pen", "music", "videoSensing", "translate", "text2speech", "makeymakey", "microbit"])

async function packCostumes(zip: JSZip, t: Target) {
  const out: any[] = []
  const list = t.costumes.length
    ? t.costumes
    : [{ name: "costume1", format: "svg" as const, dataUrl: "data:image/svg+xml;utf8," + encodeURIComponent(FALLBACK_SVG), cx: 1, cy: 1, res: 1 }]
  for (const c of list) {
    const bytes = await dataUrlBytes(c.dataUrl)
    const id = await hash32(bytes)
    zip.file(`${id}.${c.format}`, bytes)
    out.push({
      assetId: id, name: c.name, md5ext: `${id}.${c.format}`, dataFormat: c.format,
      ...(c.format === "png" ? { bitmapResolution: c.res } : {}),
      rotationCenterX: c.cx, rotationCenterY: c.cy,
    })
  }
  return out
}

const MIME_TO_FORMAT: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/wave": "wav",
  "audio/x-wav": "wav",
}

function soundFormat(dataUrl: string): string {
  const m = /^data:([^;,]+)/i.exec(dataUrl)
  const mime = (m ? m[1] : "").toLowerCase()
  return MIME_TO_FORMAT[mime] ?? "wav"
}

async function packSounds(zip: JSZip, t: Target) {
  const out: any[] = []
  for (const s of t.sounds) {
    const bytes = await dataUrlBytes(s.dataUrl)
    const id = await hash32(bytes)
    const fmt = soundFormat(s.dataUrl)
    zip.file(`${id}.${fmt}`, bytes)
    out.push({ assetId: id, name: s.name, dataFormat: fmt, format: "", rate: s.rate, sampleCount: s.samples, md5ext: `${id}.${fmt}` })
  }
  return out
}

/**
 * Add the scripts Tosh couldn't express back into the compiled blocks. Ids are prefixed so they can't
 * collide with the compiler's, and variable/list/broadcast references are pointed at the ids this build
 * uses (or defined here when the text doesn't mention them).
 */
export function mergeRaw(
  blocks: Record<string, any>,
  raw: RawScripts,
  vars: Map<string, string>,
  lists: Map<string, string>,
  broadcast: (name: string) => string,
  variables: Record<string, any>,
  listDefs: Record<string, any>,
) {
  const varMap = new Map<string, string>()
  for (const [id, def] of Object.entries(raw.vars)) {
    const name = String(def[0])
    const existing = vars.get(name)
    if (existing) varMap.set(id, existing)
    else { variables[id] = def; varMap.set(id, id); vars.set(name, id) }
  }
  const listMap = new Map<string, string>()
  for (const [id, def] of Object.entries(raw.lists)) {
    const name = String(def[0])
    const existing = lists.get(name)
    if (existing) listMap.set(id, existing)
    else { listDefs[id] = def; listMap.set(id, id); lists.set(name, id) }
  }
  const bcMap = new Map<string, string>()
  for (const [id, name] of Object.entries(raw.broadcasts)) bcMap.set(id, broadcast(name))

  const ids = new Map(Object.keys(raw.blocks).map(id => [id, "r_" + id]))
  const idOf = (id: unknown) => (typeof id === "string" && ids.has(id) ? ids.get(id)! : null)
  const prim = (p: any) => {
    if (!Array.isArray(p)) return p
    const [t, v, id] = p
    if (t === 12) return [t, v, varMap.get(id) ?? id]
    if (t === 13) return [t, v, listMap.get(id) ?? id]
    if (t === 11) return [t, v, bcMap.get(id) ?? id]
    return p
  }
  for (const [id, src] of Object.entries(raw.blocks)) {
    const b = structuredClone(src)
    b.parent = b.parent ? idOf(b.parent) : null
    b.next = b.next ? idOf(b.next) : null
    for (const [name, inp] of Object.entries<any>(b.inputs ?? {})) {
      b.inputs[name] = inp.map((x: any) => (typeof x === "string" ? idOf(x) ?? x : Array.isArray(x) ? prim(x) : x))
    }
    if (b.fields?.VARIABLE) b.fields.VARIABLE[1] = varMap.get(b.fields.VARIABLE[1]) ?? b.fields.VARIABLE[1]
    if (b.fields?.LIST) b.fields.LIST[1] = listMap.get(b.fields.LIST[1]) ?? b.fields.LIST[1]
    if (b.fields?.BROADCAST_OPTION) b.fields.BROADCAST_OPTION[1] = bcMap.get(b.fields.BROADCAST_OPTION[1]) ?? b.fields.BROADCAST_OPTION[1]
    blocks[ids.get(id)!] = b
  }
}

/** `preview`: never fail on bad code (scripts are skipped), so the stage can still show sprites while you type. */
export async function buildSb3(project: Project, opts: { preview?: boolean; signal?: AbortFlag } = {}): Promise<BuildResult> {
  const cancelled = (): BuildResult => ({ ok: false, error: "Compilation cancelled", cancelled: true })
  try {
    const zip = new JSZip()
    const globalVarIds = new Map(project.globalVars.map((n, i) => [n, `gv${i}`] as const))
    const globalListIds = new Map(project.globalLists.map((n, i) => [n, `gl${i}`] as const))
    const targets: any[] = []
    const broadcasts = new Map<string, string>()
    const broadcast = (name: string) => {
      if (!broadcasts.has(name)) broadcasts.set(name, "bc" + broadcasts.size)
      return broadcasts.get(name)!
    }
    const extensions = new Set<string>()

    for (const [ti, t] of project.targets.entries()) {
      // Checked between targets (and before packing the zip): a superseded compile stops early.
      if (opts.signal?.aborted) return cancelled()
      const scope = {
        vars: [...project.globalVars, ...(t.isStage ? [] : t.vars)],
        lists: [...project.globalLists, ...(t.isStage ? [] : t.lists)],
      }
      const parsed = parseTosh(t.code, scope)
      if (!parsed.ok && !opts.preview) return { ok: false, error: `${t.name}: ${parsed.error}` }
      const scripts = parsed.ok ? parsed.scripts : []

      const localVars = t.isStage ? [] : t.vars
      const localLists = t.isStage ? [] : t.lists
      const vars = new Map<string, string>(globalVarIds)
      const lists = new Map<string, string>(globalListIds)
      localVars.forEach((n, i) => vars.set(n, `lv${ti}_${i}`))
      localLists.forEach((n, i) => lists.set(n, `ll${ti}_${i}`))

      const variables: Record<string, any> = {}
      const listDefs: Record<string, any> = {}
      const own = t.isStage ? [globalVarIds, globalListIds] : [new Map(localVars.map(n => [n, vars.get(n)!] as const)), new Map(localLists.map(n => [n, lists.get(n)!] as const))]
      own[0].forEach((id, n) => (variables[id] = [n, 0]))
      own[1].forEach((id, n) => (listDefs[id] = [n, []]))

      let compiled: ReturnType<typeof compileTarget>
      try {
        compiled = compileTarget(scripts, { vars, lists, broadcast })
      } catch (e: any) {
        if (!opts.preview) return { ok: false, error: `${t.name}: ${e?.message ?? e}` }
        compiled = { blocks: {}, extensions: new Set() }
      }
      compiled.extensions.forEach(e => extensions.add(e))
      if (t.raw) {
        mergeRaw(compiled.blocks, t.raw, vars, lists, broadcast, variables, listDefs)
        for (const b of Object.values(t.raw.blocks)) {
          const prefix = String(b.opcode).split("_")[0]
          if (RAW_EXTENSION_PREFIXES.has(prefix)) extensions.add(prefix)
        }
      }
      const base = {
        name: t.name, variables, lists: listDefs, broadcasts: {} as Record<string, string>, blocks: compiled.blocks,
        comments: {}, currentCostume: Math.min(Math.max(0, t.current ?? 0), Math.max(0, t.costumes.length - 1)), costumes: await packCostumes(zip, t), sounds: await packSounds(zip, t), volume: 100, layerOrder: ti,
      }
      targets.push(
        t.isStage
          ? { ...base, isStage: true, tempo: 60, videoTransparency: 50, videoState: "on", textToSpeechLanguage: null }
          : { ...base, isStage: false, visible: t.visible, x: t.x, y: t.y, size: t.size, direction: t.direction, draggable: false, rotationStyle: t.rotationStyle ?? "all around" },
      )
    }

    if (opts.signal?.aborted) return cancelled()
    targets[0].broadcasts = Object.fromEntries([...broadcasts].map(([n, id]) => [id, n])) // the Stage owns broadcast messages
    zip.file("project.json", JSON.stringify({ targets, monitors: [], extensions: [...extensions], meta: { semver: "3.0.0", vm: "0.2.0", agent: "tosh3" } }))
    return { ok: true, buffer: await zip.generateAsync({ type: "arraybuffer" }) }
  } catch (e: any) {
    return { ok: false, error: String(e?.message ?? e) }
  }
}
