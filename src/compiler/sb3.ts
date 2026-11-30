import JSZip from "jszip"
import { parseTosh } from "../lang/parse"
import { compileTarget } from "./astToScratch3"
import { dataUrlBytes, hash32 } from "../project/assets"
import type { Project, Target } from "../project/model"

export type BuildResult = { ok: true; buffer: ArrayBuffer } | { ok: false; error: string }

const FALLBACK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"/>`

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

async function packSounds(zip: JSZip, t: Target) {
  const out: any[] = []
  for (const s of t.sounds) {
    const bytes = await dataUrlBytes(s.dataUrl)
    const id = await hash32(bytes)
    zip.file(`${id}.wav`, bytes)
    out.push({ assetId: id, name: s.name, dataFormat: "wav", format: "", rate: s.rate, sampleCount: s.samples, md5ext: `${id}.wav` })
  }
  return out
}

/** `preview`: never fail on bad code (scripts are skipped), so the stage can still show sprites while you type. */
export async function buildSb3(project: Project, opts: { preview?: boolean } = {}): Promise<BuildResult> {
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

    targets[0].broadcasts = Object.fromEntries([...broadcasts].map(([n, id]) => [id, n])) // the Stage owns broadcast messages
    zip.file("project.json", JSON.stringify({ targets, monitors: [], extensions: [...extensions], meta: { semver: "3.0.0", vm: "0.2.0", agent: "tosh3" } }))
    return { ok: true, buffer: await zip.generateAsync({ type: "arraybuffer" }) }
  } catch (e: any) {
    return { ok: false, error: String(e?.message ?? e) }
  }
}
