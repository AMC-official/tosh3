import JSZip from "jszip"
import { blobToDataUrl, loadImage } from "./assets"
import { soundFromBlob } from "./audio"
import { IDENT } from "../lang/defs"
import compiled from "../lang/tosh.js"
import { buildRules } from "../lang/dynamic-grammar"
import { encodeScripts } from "../lang/encode"
import { decompileTarget, sanitizeIdent } from "../compiler/decompile"
import { newId, uniqueName, type Costume, type Project, type RawScripts, type Sound, type Target } from "./model"

/** Turn an image file (svg/png/jpg/gif/webp) into a costume. Bitmaps are scaled to fit the stage. */
export async function costumeFromFile(f: File, taken: string[]): Promise<Costume> {
  const name = uniqueName(f.name.replace(/\.[^.]+$/, "") || "costume", taken)
  const url = await blobToDataUrl(f)
  const img = await loadImage(url)
  const iw = img.naturalWidth || 100, ih = img.naturalHeight || 100
  if (f.type === "image/svg+xml") return { name, format: "svg", dataUrl: url, cx: iw / 2, cy: ih / 2, res: 1 }
  const k = Math.min(1, 480 / iw, 360 / ih)
  const cv = document.createElement("canvas")
  cv.width = Math.round(iw * k); cv.height = Math.round(ih * k)
  cv.getContext("2d")!.drawImage(img, 0, 0, cv.width, cv.height)
  return { name, format: "png", dataUrl: cv.toDataURL("image/png"), cx: cv.width / 2, cy: cv.height / 2, res: 1 }
}

const MIME: Record<string, string> = { svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", wav: "audio/wav", mp3: "audio/mpeg" }

async function readCostumes(zip: JSZip, list: any[]): Promise<Costume[]> {
  const out: Costume[] = []
  for (const c of list ?? []) {
    const f = zip.file(c.md5ext ?? `${c.assetId}.${c.dataFormat}`)
    if (!f) continue
    const fmt = c.dataFormat === "svg" ? "svg" : "png"
    const bytes = await f.async("uint8array")
    let dataUrl = await blobToDataUrl(new Blob([bytes as BlobPart], { type: MIME[c.dataFormat] ?? "image/png" }))
    if (fmt === "png" && c.dataFormat !== "png") { // jpg / gif -> png
      const img = await loadImage(dataUrl)
      const cv = document.createElement("canvas")
      cv.width = img.naturalWidth; cv.height = img.naturalHeight
      cv.getContext("2d")!.drawImage(img, 0, 0)
      dataUrl = cv.toDataURL("image/png")
    }
    out.push({ name: c.name, format: fmt, dataUrl, cx: c.rotationCenterX ?? 0, cy: c.rotationCenterY ?? 0, res: fmt === "svg" ? 1 : c.bitmapResolution ?? 1 })
  }
  return out
}

async function readSounds(zip: JSZip, list: any[], notes: string[]): Promise<Sound[]> {
  const out: Sound[] = []
  for (const s of list ?? []) {
    const f = zip.file(s.md5ext ?? `${s.assetId}.${s.dataFormat}`)
    if (!f) continue
    const bytes = await f.async("uint8array")
    try { out.push(await soundFromBlob(new Blob([bytes as BlobPart], { type: MIME[s.dataFormat] ?? "audio/wav" }), s.name)) }
    catch { notes.push(`Skipped sound "${s.name}" (this browser can't decode it).`) }
  }
  return out
}

/** Import a Scratch 3 sprite (.sprite3): costumes, sounds, position and local variable names. Blocks are not converted. */
export async function importSprite3(file: File, takenSpriteNames: string[]): Promise<{ target: Target; notes: string[] }> {
  const zip = await JSZip.loadAsync(file)
  const json = JSON.parse(await zip.file("sprite.json")!.async("string"))
  const notes: string[] = []
  const costumes = await readCostumes(zip, json.costumes)
  const sounds = await readSounds(zip, json.sounds, notes)
  const blockCount = Object.keys(json.blocks ?? {}).length
  if (blockCount) notes.push(`${blockCount} Scratch blocks in this sprite were not imported (use File > Open on a whole project to convert blocks).`)
  const vars = Object.values<any>(json.variables ?? {}).map(v => v[0]).filter((n: string) => IDENT.test(n))
  const lists = Object.values<any>(json.lists ?? {}).map(v => v[0]).filter((n: string) => IDENT.test(n))
  const target: Target = {
    id: newId(), name: uniqueName(json.name || "Sprite", takenSpriteNames), isStage: false, code: "",
    vars, lists, costumes, sounds,
    x: json.x ?? 0, y: json.y ?? 0, size: json.size ?? 100, direction: json.direction ?? 90, visible: json.visible ?? true,
    current: json.currentCostume ?? 0,
  }
  return { target, notes }
}

/**
 * Blocks reachable from the top-level scripts Tosh couldn't fully express. They are kept verbatim (with the
 * variables, lists and broadcasts they mention) so saving the project does not throw them away.
 */
function collectRaw(
  blocks: Record<string, any>,
  tops: string[],
  vars: Record<string, any>,
  lists: Record<string, any>,
  broadcasts: Record<string, string>,
): RawScripts | undefined {
  if (!tops.length) return undefined
  const keep = new Set<string>()
  const todo = [...tops]
  while (todo.length) {
    const id = todo.pop()!
    if (keep.has(id) || !blocks[id]) continue
    keep.add(id)
    const b = blocks[id]
    if (b.next) todo.push(b.next)
    for (const inp of Object.values<any>(b.inputs ?? {})) {
      if (!Array.isArray(inp)) continue
      for (const x of inp) {
        if (typeof x === "string") todo.push(x)
        else if (Array.isArray(x) && typeof x[2] === "string") todo.push(x[2])
      }
    }
  }
  const usedVars: RawScripts["vars"] = {}
  const usedLists: RawScripts["lists"] = {}
  const usedBroadcasts: RawScripts["broadcasts"] = {}
  const usePrim = (p: any) => {
    if (!Array.isArray(p) || typeof p[2] !== "string") return
    if (p[0] === 12 && vars[p[2]]) usedVars[p[2]] = vars[p[2]]
    if (p[0] === 13 && lists[p[2]]) usedLists[p[2]] = lists[p[2]]
    if (p[0] === 11 && broadcasts[p[2]]) usedBroadcasts[p[2]] = broadcasts[p[2]]
  }
  for (const id of keep) {
    const b = blocks[id]
    if (b.fields?.VARIABLE?.[1] && vars[b.fields.VARIABLE[1]]) usedVars[b.fields.VARIABLE[1]] = vars[b.fields.VARIABLE[1]]
    if (b.fields?.LIST?.[1] && lists[b.fields.LIST[1]]) usedLists[b.fields.LIST[1]] = lists[b.fields.LIST[1]]
    for (const inp of Object.values<any>(b.inputs ?? {})) {
      if (!Array.isArray(inp)) continue
      for (const x of inp) if (Array.isArray(x)) usePrim(x)
    }
  }
  return {
    blocks: Object.fromEntries([...keep].map(id => [id, blocks[id]])),
    vars: usedVars,
    lists: usedLists,
    broadcasts: usedBroadcasts,
  }
}

/** What kind of project file is this? Scratch 3 is a zip with project.json holding `targets`; anything else needs converting. */
export async function sniffProject(buffer: ArrayBuffer): Promise<"sb3" | "legacy"> {
  try {
    const zip = await JSZip.loadAsync(buffer)
    const pj = zip.file("project.json")
    if (!pj) return "legacy"
    const json = JSON.parse(await pj.async("string"))
    return Array.isArray(json.targets) ? "sb3" : "legacy"
  } catch {
    return "legacy" // not a zip: a Scratch 1.x .sb file
  }
}

/**
 * Open a Scratch 3 project: every sprite's costumes, sounds, variables, lists and custom blocks, and its Scratch
 * blocks converted back to Tosh text.
 */
export async function importSb3(buffer: ArrayBuffer): Promise<{ project: Project; notes: string[] }> {
  const zip = await JSZip.loadAsync(buffer)
  const json = JSON.parse(await zip.file("project.json")!.async("string"))
  const notes: string[] = []
  const stage = (json.targets as any[]).find(t => t.isStage)
  const sprites = (json.targets as any[]).filter(t => !t.isStage)
  if (!stage) throw new Error("This project has no Stage.")

  // Tosh names must be single words; give every variable/list a valid, unique name.
  const uniqueIn = (taken: Set<string>, original: string) => {
    let n = sanitizeIdent(original)
    if (["end", "else", "define"].includes(n)) n += "_"
    while (taken.has(n)) n += "_"
    taken.add(n)
    if (n !== original) notes.push(`Renamed “${original}” to ${n}.`)
    return n
  }
  const globalVarNames = new Map<string, string>(), globalListNames = new Map<string, string>()
  const takenVars = new Set<string>(), takenLists = new Set<string>()
  for (const [id, v] of Object.entries<any>(stage.variables ?? {})) globalVarNames.set(id, uniqueIn(takenVars, v[0]))
  for (const [id, v] of Object.entries<any>(stage.lists ?? {})) globalListNames.set(id, uniqueIn(takenLists, v[0]))

  const targets: Target[] = []
  for (const t of [stage, ...sprites]) {
    const isStage = !!t.isStage
    const varNames = new Map(globalVarNames), listNames = new Map(globalListNames)
    const localVars: string[] = [], localLists: string[] = []
    if (!isStage) {
      const tv = new Set(takenVars), tl = new Set(takenLists)
      for (const [id, v] of Object.entries<any>(t.variables ?? {})) { const n = uniqueIn(tv, v[0]); varNames.set(id, n); localVars.push(n) }
      for (const [id, v] of Object.entries<any>(t.lists ?? {})) { const n = uniqueIn(tl, v[0]); listNames.set(id, n); localLists.push(n) }
    }
    const d = decompileTarget(t.blocks ?? {}, varNames, listNames)
    const scope = { vars: [...varNames.values()], lists: [...listNames.values()] }
    const enc = encodeScripts(buildRules(compiled.ParserRules as any[], scope, d.customs), d.scripts)
    d.notes.forEach(n => notes.push(`${t.name}: ${n}`))
    const raw = collectRaw(
      t.blocks ?? {},
      d.preserved,
      { ...(stage.variables ?? {}), ...(t.variables ?? {}) },
      { ...(stage.lists ?? {}), ...(t.lists ?? {}) },
      stage.broadcasts ?? {},
    )
    if (raw) notes.push(`${t.name}: kept ${d.preserved.length} script(s) with blocks Tosh can't express; they are saved back unchanged.`)

    targets.push({
      id: isStage ? "stage" : newId(), name: isStage ? "Stage" : t.name, isStage, code: enc.text,
      vars: localVars, lists: localLists, raw,
      costumes: await readCostumes(zip, t.costumes), sounds: await readSounds(zip, t.sounds, notes),
      x: t.x ?? 0, y: t.y ?? 0, size: t.size ?? 100, direction: t.direction ?? 90, visible: t.visible ?? true,
      current: t.currentCostume ?? 0,
    })
  }
  return { project: { targets, globalVars: [...globalVarNames.values()], globalLists: [...globalListNames.values()] }, notes }
}
