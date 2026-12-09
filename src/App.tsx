import { useEffect, useMemo, useRef, useState } from "react"
import Editor, { type EditorHandle } from "./components/Editor"
import SnippetsDialog from "./components/SnippetsDialog"
import VersionsDialog from "./components/VersionsDialog"
import Player, { PlayerHandle } from "./components/Player"
import Toolbar from "./components/Toolbar"
import DataPanel from "./components/DataPanel"
import SpriteInfo from "./components/SpriteInfo"
import SpriteSelector from "./components/SpriteSelector"
import BackpackPanel from "./components/BackpackPanel"
import ProjectsDialog from "./components/ProjectsDialog"
import AssetLibraryDialog from "./components/AssetLibraryDialog"
import { type AssetEntry } from "./project/assetLibrary"
import CostumesTab from "./components/CostumesTab"
import SoundsTab from "./components/SoundsTab"
import { Icon, type IconName } from "./components/Icons"
import BootLoader from "./components/BootLoader"
import CommandPalette, { type Command } from "./components/CommandPalette"
import CompilerLoader, { type CompilerStatus } from "./components/CompilerLoader"
import { useCompilation } from "./compiler/useCompilation"
import { scanDefines } from "./lang/defs"
import { EXAMPLES, defaultProject, makeSprite, type SpriteKind } from "./project/examples"
import { costumeFromFile, importSb3, importSprite3, sniffProject } from "./project/import"
import { newId, uniqueName, type Costume, type Project, type Sound, type Target } from "./project/model"
import { addRecent, clearAutosave, listRecent, loadAutosave, removeRecent, saveAutosave, type RecentEntry } from "./project/storage"
import { useHistory } from "./project/history"
import { addToBackpack, setBackpackZoneDrop, type BackpackItem, type BackpackPlace } from "./project/backpack"
import type { Watcher } from "./sandbox/protocol"
import { VENDOR_BOOT_ORDER } from "./sandbox/vendorOrder"

const MOD = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+"

type Tab = "code" | "costumes" | "sounds"
/** Which panel is open as a full-screen sheet on phones (always null on desktop). */
type Pane = "stage" | "data" | null

export default function App() {
  const [initialProject] = useState(defaultProject)
  const { state: project, set: setProject, reset: resetProject, undo, redo, canUndo, canRedo } = useHistory<Project>(initialProject)
  const [projectName, setProjectName] = useState("Untitled")
  // Loading states
  const [booting, setBooting] = useState(true)
  const [compiling, setCompiling] = useState(false)
  const [compilerStatus, setCompilerStatus] = useState<CompilerStatus>("parsing")
  const [recent, setRecent] = useState<RecentEntry[]>([])
  const [selId, setSelId] = useState(() => project.targets[1].id)
  const [tab, setTab] = useState<Tab>("code")
  const [pane, setPane] = useState<Pane>(null)
  const [backpackOpen, setBackpackOpen] = useState(false)
  const [projectsOpen, setProjectsOpen] = useState(false)
  const [assetLibraryOpen, setAssetLibraryOpen] = useState(false)
  const [assetLibraryFilter, setAssetLibraryFilter] = useState<AssetEntry["kind"] | undefined>(undefined)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [snippetsOpen, setSnippetsOpen] = useState(false)
  const [versionsOpen, setVersionsOpen] = useState(false)
  const [exportingHtml, setExportingHtml] = useState(false)
  const editorRef = useRef<EditorHandle>(null)
  // Variables pinned onto the stage (see the eye in the variables panel).
  // "g:name" is a global, "l:targetId:name" a sprite's own.
  const [monitors, setMonitors] = useState<string[]>([])
  const [stageFs, setStageFs] = useState(false) // the stage is fullscreen, so the phone sheet must sit above the bottom bar
  const [stageSmall, setStageSmall] = useState(false) // PC: the stage column is in its compact width
  const [rev, setRev] = useState(0) // bumped when code is changed from outside the editor
  const [dark, setDark] = useState(() => {
    try { const v = localStorage.getItem("tosh3-theme"); if (v) return v === "dark" } catch { /* storage blocked */ }
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false
  })
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark)
    try { localStorage.setItem("tosh3-theme", dark ? "dark" : "light") } catch { /* ignore */ }
  }, [dark])
  // Dismiss boot loader after initial load (autosave restoration + hydration)
  useEffect(() => {
    const timer = setTimeout(() => setBooting(false), 300)
    return () => clearTimeout(timer)
  }, [])

  // Track the visual viewport so the layout shrinks above the on-screen keyboard on phones
  // (100dvh does not account for the keyboard in iOS Safari). `--kb-h` is the part of the
  // layout viewport the keyboard covers; the CSS uses it to drop the phone nav bar's reserved
  // space while typing, so the editor reaches the keyboard instead of leaving a dead strip.
  useEffect(() => {
    const vv = window.visualViewport
    const root = document.documentElement
    const apply = () => {
      const h = Math.round(vv?.height ?? window.innerHeight)
      const kb = Math.max(0, Math.round(window.innerHeight - h))
      root.style.setProperty("--app-h", `${h}px`)
      root.style.setProperty("--kb-h", `${kb}px`)
      root.classList.toggle("kb-open", kb > 0)
    }
    apply()
    vv?.addEventListener("resize", apply)
    window.addEventListener("resize", apply)
    window.addEventListener("orientationchange", apply)
    return () => {
      vv?.removeEventListener("resize", apply)
      window.removeEventListener("resize", apply)
      window.removeEventListener("orientationchange", apply)
    }
  }, [])
  useEffect(() => {
    if (!pane) return
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setPane(null) }
    window.addEventListener("keydown", k)
    return () => window.removeEventListener("keydown", k)
  }, [pane])

  const player = useRef<PlayerHandle>(null)
  const projectRef = useRef(project)
  projectRef.current = project

  // Compilation runs on a worker thread, debounced and cancellable (see CompilationManager).
  const { compile, check: checkSyntax, status: compileStatus } = useCompilation()
  // While a build is in flight the loader shows the phase the compiler reports.
  useEffect(() => {
    if (compileStatus === "queued" || compileStatus === "compiling") setCompilerStatus(compileStatus)
  }, [compileStatus])

  // Restore the last autosaved project on first load (if any).
  useEffect(() => {
    let cancelled = false
    loadAutosave().then(p => {
      if (cancelled || !p) return
      resetProject(p)
      setSelId((p.targets.find(t => !t.isStage) ?? p.targets[0]).id)
      setRev(r => r + 1)
      setProjectName("Untitled (restored)")
    }).catch(() => { /* storage blocked */ })
    listRecent().then(r => { if (!cancelled) setRecent(r) }).catch(() => {})
    return () => { cancelled = true }
  }, [])

  // Debounced autosave: persist the project a short while after any change.
  const autosaveTimer = useRef<number | null>(null)
  useEffect(() => {
    if (autosaveTimer.current) window.clearTimeout(autosaveTimer.current)
    autosaveTimer.current = window.setTimeout(() => {
      saveAutosave(project).then(r => { if (!r.ok && r.quota) player.current?.warn("Storage quota exceeded; autosave skipped.") }).catch(() => { /* storage blocked */ })
    }, 1500)
    return () => { if (autosaveTimer.current) window.clearTimeout(autosaveTimer.current) }
  }, [project])

  // Flush any pending autosave when the tab is hidden or closed, so a quick
  // reload / tab close never loses the last edits.
  useEffect(() => {
    const flush = () => {
      if (autosaveTimer.current) { window.clearTimeout(autosaveTimer.current); autosaveTimer.current = null }
      saveAutosave(projectRef.current).then(r => { if (!r.ok && r.quota) player.current?.warn("Storage quota exceeded; autosave skipped.") }).catch(() => { /* storage blocked */ })
    }
    const onVis = () => { if (document.visibilityState === "hidden") flush() }
    window.addEventListener("pagehide", flush)
    window.addEventListener("beforeunload", flush)
    document.addEventListener("visibilitychange", onVis)
    return () => {
      window.removeEventListener("pagehide", flush)
      window.removeEventListener("beforeunload", flush)
      document.removeEventListener("visibilitychange", onVis)
    }
  }, [])

  // ---- undo / redo
  // Every project edit goes through setProject, which records an undo step, so
  // the history covers code, costumes, sounds, sprites and variables alike.
  const step = (dir: "undo" | "redo") => {
    const changed = dir === "undo" ? undo() : redo()
    // The code editor only reloads its text when rev changes.
    if (changed) setRev(r => r + 1)
  }
  const stepRef = useRef(step)
  stepRef.current = step
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.repeat) return
      const key = e.key.toLowerCase()
      const isRedo = key === "y" || (key === "z" && e.shiftKey)
      if (!isRedo && !(key === "z" && !e.shiftKey)) return
      // Small text fields keep their own undo; everywhere else (the code
      // editor, the stage, the sprites) this steps through the project history.
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return
      e.preventDefault()
      // Stop the code editor's own undo from running on top of this one.
      e.stopPropagation()
      stepRef.current(isRedo ? "redo" : "undo")
    }
    window.addEventListener("keydown", k, true)
    return () => window.removeEventListener("keydown", k, true)
  }, [])

  // Cmd/Ctrl+K opens the command palette from anywhere, including from inside the editor.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "k") return
      e.preventDefault()
      e.stopPropagation()
      setPaletteOpen(open => !open)
    }
    window.addEventListener("keydown", k, true)
    return () => window.removeEventListener("keydown", k, true)
  }, [])

  // Keep the selection valid after undoing away a sprite.
  useEffect(() => {
    if (!project.targets.some(t => t.id === selId))
      setSelId((project.targets.find(t => !t.isStage) ?? project.targets[0]).id)
  }, [project.targets, selId])

  const target = project.targets.find(t => t.id === selId) ?? project.targets[0]
  const edit = (id: string, fn: (t: Target) => Target) =>
    setProject(p => ({ ...p, targets: p.targets.map(t => (t.id === id ? fn(t) : t)) }))

  const defs = useMemo(
    () => ({
      vars: [...project.globalVars, ...(target.isStage ? [] : target.vars)],
      lists: [...project.globalLists, ...(target.isStage ? [] : target.lists)],
      custom: scanDefines(target.code),
    }),
    [project.globalVars, project.globalLists, target.vars, target.lists, target.code, target.isStage],
  )

  // ---- stage monitors
  const monitorKey = (name: string, scope: "global" | "local") => (scope === "global" ? `g:${name}` : `l:${target.id}:${name}`)
  const monitored = (name: string, scope: "global" | "local") => monitors.includes(monitorKey(name, scope))
  const toggleMonitor = (name: string, scope: "global" | "local") =>
    setMonitors(prev => {
      const key = monitorKey(name, scope)
      return prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
    })
  /** The pinned variables, with the sprite that owns each one (renames follow). */
  const watchers = useMemo<Watcher[]>(() => {
    const out: Watcher[] = []
    for (const key of monitors) {
      const [scope, ...rest] = key.split(":")
      if (scope === "g") {
        const name = rest.join(":")
        out.push({ key, label: name, scope: "global", name })
        continue
      }
      const [id, ...nameParts] = rest
      const owner = project.targets.find(t => t.id === id)
      if (!owner) continue // that sprite is gone
      const name = nameParts.join(":")
      out.push({ key, label: `${owner.name}.${name}`, scope: "local", name, sprite: owner.name })
    }
    return out
  }, [monitors, project.targets])

  // Dismiss the compiler loader (tap or after a short hold on complete/error)
  const loaderTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const dismissLoader = () => {
    if (loaderTimer.current) {
      clearTimeout(loaderTimer.current)
      loaderTimer.current = null
    }
    setCompiling(false)
  }
  // Show the final state (complete/error) briefly, then fade the loader out.
  const scheduleDismiss = () => {
    if (loaderTimer.current) clearTimeout(loaderTimer.current)
    loaderTimer.current = setTimeout(() => {
      loaderTimer.current = null
      setCompiling(false)
    }, 2000)
  }

  // ---- running
  const run = async () => {
    setCompiling(true)
    setCompilerStatus("compiling")
    player.current?.event("Run: compiling the project…")
    const t0 = performance.now()
    const r = await compile(projectRef.current, { debounceMs: 0 })
    if (!r.ok) {
      if (r.cancelled) { setCompiling(false); return } // a newer compile took over the loader
      setCompilerStatus("error")
      player.current?.error(r.error)
      scheduleDismiss()
      return
    }
    player.current?.event(`Run: compiled in ${Math.round(performance.now() - t0)} ms (${r.buffer.byteLength} bytes), loading the stage`)
    setCompilerStatus("vm-init")
    player.current?.run(r.buffer)
    setCompilerStatus("complete")
    scheduleDismiss()
  }
  /** Show sprites on the stage without running (tolerates code that doesn't parse yet). */
  const showStage = async () => {
    setCompiling(true)
    const r = await compile(projectRef.current, { preview: true, debounceMs: 0 })
    if (!r.ok) {
      if (r.cancelled) { setCompiling(false); return }
      setCompilerStatus("error")
      scheduleDismiss()
      return
    }
    player.current?.load(r.buffer)
    setCompilerStatus("complete")
    scheduleDismiss()
  }
  const download = async () => {
    const r = await compile(projectRef.current, { debounceMs: 0 })
    if (!r.ok) {
      if (r.cancelled) return
      return player.current?.error(r.error)
    }
    const a = document.createElement("a")
    a.href = URL.createObjectURL(new Blob([r.buffer], { type: "application/x.scratch.sb3" }))
    a.download = "project.sb3"
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    player.current?.event(`Saved project.sb3 (${r.buffer.byteLength} bytes)`)
  }

  /** Export the compiled project as a single self-contained HTML file. */
  const exportHtml = async () => {
    if (exportingHtml) return
    setExportingHtml(true)
    try {
      const r = await compile(projectRef.current, { debounceMs: 0 })
      if (!r.ok) {
        if (r.cancelled) return
        return player.current?.error(r.error)
      }
      const base = (import.meta.env.BASE_URL || "/").replace(/\/$/, "") + "/"
      const fetchText = async (p: string) => {
        const res = await fetch(base + p)
        if (!res.ok) throw new Error(`Could not load ${p} (${res.status})`)
        return res.text()
      }
      const fetched = await Promise.all(VENDOR_BOOT_ORDER.map(p => fetchText(p)))
      const bundleByPath = Object.fromEntries(VENDOR_BOOT_ORDER.map((p, i) => [p, fetched[i]]))
      const storage = bundleByPath["vendor/scratch-storage.js"]
      const svg = bundleByPath["vendor/scratch-svg-renderer.js"]
      const vm = bundleByPath["vendor/scratch-vm.js"]
      const render = bundleByPath["vendor/scratch-render.js"]
      const sandboxMain = await fetchText("sandbox/sandbox-main.js")
      // base64-encode the sb3 buffer in chunks (btoa chokes on huge strings).
      const bytes = new Uint8Array(r.buffer)
      let binary = ""
      const CHUNK = 0x8000
      for (let i = 0; i < bytes.length; i += CHUNK) {
        binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + CHUNK)))
      }
      const projectB64 = btoa(binary)
      const safe = (s: string) => s.replace(/<\/script>/gi, "<\\/script>")
      const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${projectName.replace(/&/g, "&amp;").replace(/[<>]/g, "")} — Tosh3 export</title>
<style>
  html, body { margin: 0; height: 100%; background: #000; overflow: hidden; }
  body { display: grid; place-items: center; font-family: system-ui, sans-serif; }
  #stage { display: block; background: #fff; }
  #out { position: absolute; top: 0; left: 0; margin: 0; padding: 4px; max-width: 90vw; color: #c00; font: 12px monospace; white-space: pre-wrap; }
  #hint { position: absolute; bottom: 8px; left: 0; right: 0; text-align: center; color: #aaa; font: 12px system-ui; }
</style>
</head>
<body>
<canvas id="stage" width="480" height="360"></canvas>
<pre id="out"></pre>
<div id="hint">Exported from Tosh3 — click the stage to enable sound.</div>
<script>${safe(storage)}</script>
<script>${safe(svg)}</script>
<script>${safe(vm)}</script>
<script>${safe(render)}</script>
<script>window.__TOSH_PROJECT = "${projectB64}";</script>
<script>
(function () {
  function decode(b64) {
    var bin = atob(b64);
    var buf = new ArrayBuffer(bin.length);
    var v = new Uint8Array(buf);
    for (var i = 0; i < bin.length; i++) v[i] = bin.charCodeAt(i);
    return buf;
  }
  function load() {
    try {
      var buf = decode(window.__TOSH_PROJECT);
      window.postMessage({ type: "load", buffer: buf, autostart: true }, "*");
    } catch (e) {
      var o = document.getElementById("out");
      if (o) o.textContent = "Could not load the project: " + (e && e.message ? e.message : e);
    }
  }
  var loaded = false;
  function loadOnce() { if (loaded) return; loaded = true; load(); }
  window.addEventListener("message", function (ev) {
    if (ev.data && ev.data.type === "ready") loadOnce();
  });
  // If the sandbox was already ready (or signals differently), try once after load.
  window.addEventListener("load", function () { setTimeout(loadOnce, 300); });
})();
</script>
<script>${safe(sandboxMain)}</script>
</body>
</html>`
      const a = document.createElement("a")
      a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }))
      a.download = (projectName || "project").replace(/[^\w.-]+/g, "_") + ".html"
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 1000)
      player.current?.event(`Exported standalone HTML (${Math.round(html.length / 1024)} KB)`)
    } catch (e: any) {
      player.current?.error(`Could not export HTML: ${e?.message ?? e}`)
    } finally {
      setExportingHtml(false)
    }
  }

  /**
   * Start over with a fresh project (and replace the autosave, so a reload does
   * not bring the old one back). It warns first unless the project is still
   * untouched or a copy of it is already saved in “My projects”.
   */
  const newProject = () => {
    const blank = JSON.stringify(project) === JSON.stringify(initialProject)
    const saved = recent.some(e => JSON.stringify(e.project) === JSON.stringify(project))
    if (!blank && !saved && !window.confirm(
      "This project has no copy in “My projects” yet. Start a new one and lose these changes?\n\n" +
      "Cancel keeps this project; save it in “My projects” first to keep a copy.",
    )) return
    const next = defaultProject()
    clearAutosave().catch(() => { /* storage blocked */ })
    resetProject(next)
    setProjectName("Untitled")
    setSelId(next.targets[1].id)
    setRev(r => r + 1)
    setTab("code")
    player.current?.info("Started a new project.")
  }

  // Reload the stage for structural changes only (sprites, costumes, starting costume).
  // Position, size, direction, visibility and the name are patched into the live VM by patchTarget.
  const previewKey = project.targets
    .map(t => [t.id, t.current ?? 0, t.costumes.map(c => c.name + c.dataUrl.length + c.cx + c.cy).join(",")].join(":"))
    .join("|")
  const showStageRef = useRef(showStage)
  showStageRef.current = showStage
  useEffect(() => {
    const t = setTimeout(() => showStageRef.current(), 350)
    return () => clearTimeout(t)
  }, [previewKey])

  // ---- open a Scratch project (.sb3 directly; .sb2 / .sb are converted by the stage's VM first)
  const openProject = async (file: File) => {
    if (!window.confirm(`Open “${file.name}”? This replaces the current project.`)) return
    try {
      let buf = await file.arrayBuffer()
      if ((await sniffProject(buf)) === "legacy") {
        player.current?.info(`Converting ${file.name} (Scratch 2 / 1 format)…`)
        buf = await player.current!.convert(buf)
      }
      const { project: next, notes } = await importSb3(buf)
      resetProject(next)
      setProjectName(file.name.replace(/\.(sb3|sb2|sb)$/i, ""))
      setSelId((next.targets.find(t => !t.isStage) ?? next.targets[0]).id)
      setRev(r => r + 1)
      setTab("code")
      player.current?.info(`Opened ${file.name}: ${next.targets.length - 1} sprite(s).`)
      notes.forEach(n => player.current?.info(n))
      addRecent(file.name.replace(/\.(sb3|sb2|sb)$/i, ""), next).then(r => setRecent(prev => [r, ...prev.filter(e => e.id !== r.id)].slice(0, 25))).catch(() => {})
    } catch (e: any) {
      player.current?.error(`Could not open ${file.name}: ${e?.message ?? e}`)
    }
  }

  // ---- code
  const setCode = (text: string) => target.code !== text && edit(target.id, t => ({ ...t, code: text }))
  const replaceCode = (code: string) => { edit(target.id, t => ({ ...t, code })); setRev(r => r + 1) }
  const example = (name: string) => {
    const ex = EXAMPLES[name]
    setProject(p => ({ ...p, globalVars: [...p.globalVars, ...(ex.vars ?? []).filter(v => !p.globalVars.includes(v) && !target.vars.includes(v))] }))
    replaceCode(ex.code)
    setTab("code")
  }

  // ---- variables, lists, custom blocks
  const addName = (kind: "var" | "list", name: string, scope: "global" | "local") => {
    if (scope === "global" || target.isStage)
      setProject(p => (kind === "var" ? { ...p, globalVars: [...p.globalVars, name] } : { ...p, globalLists: [...p.globalLists, name] }))
    else edit(target.id, t => (kind === "var" ? { ...t, vars: [...t.vars, name] } : { ...t, lists: [...t.lists, name] }))
  }
  const removeName = (kind: "var" | "list", name: string, scope: "global" | "local") => {
    if (scope === "global")
      setProject(p => (kind === "var" ? { ...p, globalVars: p.globalVars.filter(n => n !== name) } : { ...p, globalLists: p.globalLists.filter(n => n !== name) }))
    else edit(target.id, t => (kind === "var" ? { ...t, vars: t.vars.filter(n => n !== name) } : { ...t, lists: t.lists.filter(n => n !== name) }))
  }
  const newBlock = (header: string) => {
    replaceCode(target.code.replace(/\s*$/, target.code.trim() ? "\n\n" : "") + `define ${header}\n  \nend\n`)
    setTab("code")
  }

  // ---- sprites
  const spriteNames = () => projectRef.current.targets.map(t => t.name)
  const pushSprite = (s: Target, goTo: Tab = "code") => {
    setProject(p => ({ ...p, targets: [...p.targets, s] }))
    setSelId(s.id)
    setTab(goTo)
  }
  const addSprite = (kind: SpriteKind) => {
    const taken = spriteNames()
    const s = makeSprite(kind, uniqueName(kind === "Empty (paint)" ? "Sprite" : kind, taken), ((taken.length * 70) % 300) - 120)
    pushSprite(s, kind === "Empty (paint)" ? "costumes" : "code")
  }
  const uploadSprite = async (file: File) => {
    try {
      if (/\.sprite3$/i.test(file.name)) {
        const { target: t, notes } = await importSprite3(file, spriteNames())
        pushSprite(t)
        notes.forEach(n => player.current?.info(n))
      } else {
        const c = await costumeFromFile(file, [])
        const t = makeSprite("Empty (paint)", uniqueName(c.name, spriteNames()), 0)
        pushSprite({ ...t, id: newId(), costumes: [c] })
      }
    } catch (e: any) {
      player.current?.error(`Could not import "${file.name}": ${e?.message ?? e}`)
    }
  }
  const deleteSprite = (id: string) => {
    setProject(p => ({ ...p, targets: p.targets.filter(t => t.id !== id) }))
    if (id === selId) setSelId(project.targets[0].id)
  }
  /** Copy a sprite (costumes, sounds, scripts and its own variables) and select the copy. */
  const duplicateSprite = (id: string) => {
    const t = project.targets.find(x => x.id === id)
    if (!t || t.isStage) return
    const copy: Target = {
      ...t,
      id: newId(),
      name: uniqueName(t.name, spriteNames()),
      costumes: t.costumes.map(c => ({ ...c })),
      sounds: t.sounds.map(s => ({ ...s })),
      vars: [...t.vars],
      lists: [...t.lists],
    }
    setProject(p => {
      const i = p.targets.findIndex(x => x.id === id)
      const next = [...p.targets]
      next.splice(i + 1, 0, copy)
      return { ...p, targets: next }
    })
    setSelId(copy.id)
    setTab("code")
    player.current?.info(`Duplicated ${t.name} as ${copy.name}.`)
  }
  /** Move a sprite one step forward (1) or back (-1) in the drawing order. */
  const moveLayer = (id: string, dir: 1 | -1) =>
    setProject(p => {
      const i = p.targets.findIndex(x => x.id === id)
      const j = i + dir
      if (i < 1 || j < 1 || j >= p.targets.length) return p
      const next = [...p.targets]
      const move = next[i]
      next[i] = next[j]
      next[j] = move
      return { ...p, targets: next }
    })

  // ---- backpack: a local library reused across projects
  const saveToBackpack = (entry: Parameters<typeof addToBackpack>[0]) =>
    addToBackpack(entry)
      .then(i => { player.current?.info(`Saved ${i.kind} “${i.name}” to the backpack.`); return i })
      .catch(() => { player.current?.error("Could not save that to the backpack."); return null })
  /** A copy of a saved sprite, with a fresh id and a name that does not clash. */
  const addBackpackSprite = (t: Target) => {
    pushSprite({
      ...t,
      id: newId(),
      name: uniqueName(t.name, spriteNames()),
      costumes: t.costumes.map(c => ({ ...c })),
      sounds: t.sounds.map(s => ({ ...s })),
    })
  }
  const insertCostume = (c: Costume) =>
    edit(target.id, t => ({ ...t, costumes: [...t.costumes, { ...c, name: uniqueName(c.name, t.costumes.map(x => x.name)) }] }))
  const insertSound = (s: Sound) =>
    edit(target.id, t => ({ ...t, sounds: [...t.sounds, { ...s, name: uniqueName(s.name, t.sounds.map(x => x.name)) }] }))
  const insertBackdrop = (c: Costume) => {
    setProject(p => ({
      ...p,
      targets: p.targets.map(t => t.isStage ? { ...t, costumes: [...t.costumes, { ...c, name: uniqueName(c.name, t.costumes.map(x => x.name)) }] } : t),
    }))
  }
  const addAsset = async (entry: AssetEntry) => {
    try {
      const made = await entry.make()
      if (entry.kind === "sprite") pushSprite(made as Target)
      else if (entry.kind === "backdrop") insertBackdrop(made as Costume)
      else if (entry.kind === "costume") insertCostume(made as Costume)
      else if (entry.kind === "sound") insertSound(made as Sound)
      player.current?.info(`Added “${entry.name}” from the asset library.`)
    } catch (e: any) {
      player.current?.error(`Could not add “${entry.name}”: ${e?.message ?? e}`)
    }
  }
  /** Dropping an entry on the sprites, costumes or sounds list. */
  const dropBackpack = (item: BackpackItem, where: "sprites" | "costumes" | "sounds") => {
    if (item.kind === "sprite" && item.target) {
      if (where === "sprites") return addBackpackSprite(item.target)
      if (where === "costumes") return item.target.costumes.forEach(insertCostume)
      return item.target.sounds.forEach(insertSound)
    }
    if (item.kind === "costume" && item.costume) {
      if (where === "costumes") return insertCostume(item.costume)
      // Dropped on the sprite list: a new sprite whose only costume is that one.
      return pushSprite({
        ...makeSprite("Empty (paint)", uniqueName(item.costume.name, spriteNames()), 0),
        id: newId(),
        costumes: [{ ...item.costume }],
      })
    }
    if (item.kind === "sound" && item.sound) insertSound(item.sound)
  }
  // A finger drag in the strip drops onto the lists themselves; HTML5 drag and
  // drop does not exist on a phone, so the backpack tracks the pointer instead.
  const zoneDrop = useRef(dropBackpack)
  zoneDrop.current = dropBackpack
  useEffect(() => {
    setBackpackZoneDrop((item, zone) => zoneDrop.current(item, zone))
    return () => setBackpackZoneDrop(() => {})
  }, [])

  /** Open a saved project from “My projects”; it replaces the current one. */
  const openSaved = (next: Project, name: string) => {
    if (!window.confirm(`Open “${name}”? This replaces the current project.`)) return
    resetProject(next)
    setProjectName(name)
    setSelId((next.targets.find(t => !t.isStage) ?? next.targets[0]).id)
    setRev(r => r + 1)
    setTab("code")
    setProjectsOpen(false)
    player.current?.info(`Opened “${name}”.`)
  }
  /** Keep a copy of the current project in “My projects”. */
  const saveToList = () => {
    addRecent(projectName, project)
      .then(r => setRecent(prev => [r, ...prev.filter(e => e.id !== r.id)].slice(0, 25)))
      .catch(() => player.current?.error("Could not save this project on this device."))
  }
  const duplicateRecent = (id: string) => {
    const entry = recent.find(e => e.id === id)
    if (!entry) return
    addRecent(`${entry.name} copy`, entry.project)
      .then(r => setRecent(prev => [r, ...prev.filter(e => e.id !== r.id)].slice(0, 25)))
      .catch(() => player.current?.error("Could not copy that project."))
  }
  const deleteRecent = (id: string) => {
    removeRecent(id).then(() => setRecent(prev => prev.filter(e => e.id !== id))).catch(() => {})
  }
  const patchTarget = (patch: Partial<Target>) => {
    edit(target.id, t => ({ ...t, ...patch }))
    if (!target.isStage) player.current?.patch(target.name, patch) // live on the running VM
  }
  const pickSprite = (id: string) => { setSelId(id); setPane(null) }

  // ---- command palette (Cmd/Ctrl+K)
  // Every entry calls one of the app's real actions, so the palette cannot drift from the UI.
  const commands: Command[] = [
    { id: "run", group: "Project", label: "Run project", hint: "green flag", icon: "playTri", keywords: "start play space test", run },
    { id: "stop", group: "Project", label: "Stop everything", icon: "stopSquare", keywords: "halt end scripts", run: () => player.current?.stop() },
    { id: "new", group: "Project", label: "New project", icon: "newFile", keywords: "blank start over reset", run: newProject },
    { id: "save", group: "Project", label: "Save the project as .sb3", icon: "download", keywords: "export download file", run: download },
    { id: "projects", group: "Project", label: "My projects…", icon: "library", keywords: "open load saved recent", run: () => setProjectsOpen(true) },
    { id: "assets", group: "Project", label: "Asset library…", icon: "assets", keywords: "costume sound backdrop sprite insert", run: () => { setAssetLibraryFilter(undefined); setAssetLibraryOpen(true) } },
    { id: "backpack", group: "Project", label: "Toggle the backpack", icon: "backpack", keywords: "storage items copy", run: () => setBackpackOpen(o => !o) },
    { id: "snippets", group: "Project", label: "Snippets…", icon: "code", keywords: "snippet library reusable insert code", run: () => setSnippetsOpen(true) },
    { id: "versions", group: "Project", label: "Version history…", icon: "history", keywords: "version history snapshot diff restore", run: () => setVersionsOpen(true) },
    { id: "export-html", group: "Project", label: "Export as standalone HTML", icon: "image", keywords: "export html standalone share run offline", run: exportHtml },
    ...(canUndo ? [{ id: "undo", group: "Edit", label: "Undo", hint: `${MOD}Z`, icon: "undo" as IconName, run: () => step("undo") }] : []),
    ...(canRedo ? [{ id: "redo", group: "Edit", label: "Redo", hint: `${MOD}⇧Z`, icon: "redo" as IconName, run: () => step("redo") }] : []),
    { id: "panel-code", group: "View", label: "Show the code editor", icon: "code", keywords: "script tab panel", run: () => { setPane(null); setTab("code") } },
    { id: "panel-stage", group: "View", label: "Show the stage", icon: "eye", keywords: "player preview run sprites", run: () => setPane("stage") },
    { id: "panel-data", group: "View", label: "Show variables & blocks", icon: "group", keywords: "variables lists custom block panel", run: () => setPane("data") },
    { id: "tab-costumes", group: "View", label: target.isStage ? "Show the backdrops" : "Show the sprite editor", icon: "brush", keywords: "costume paint draw backdrop", run: () => setTab("costumes") },
    { id: "tab-sounds", group: "View", label: "Show the sounds", icon: "speaker", keywords: "audio sound editor", run: () => setTab("sounds") },
    { id: "theme", group: "View", label: dark ? "Switch to light mode" : "Switch to dark mode", icon: dark ? "sun" : "moon", keywords: "theme colour scheme night", run: () => setDark(d => !d) },
    ...project.targets.map(t => ({
      id: `sprite:${t.id}`,
      group: "Sprites",
      label: `Switch to ${t.isStage ? "the stage" : t.name}`,
      icon: "cursor" as IconName,
      keywords: `sprite ${t.isStage ? "stage backdrop" : "character target"}`,
      run: () => { setSelId(t.id); setPane(null) },
    })),
    ...Object.keys(EXAMPLES).map(name => ({
      id: `example:${name}`,
      group: "Examples",
      label: `Load example: ${name}`,
      icon: "code" as IconName,
      keywords: "example snippet template try",
      run: () => example(name),
    })),
  ]

  const tabBtn = (t: Tab, label: string, icon: IconName) => (
    <button
      onClick={() => setTab(t)}
      className={`flex shrink-0 items-center gap-2 px-3 py-2 text-sm sm:px-4 ${tab === t ? "border-b-2 border-violet-600 font-semibold text-violet-700" : "text-neutral-600 hover:bg-neutral-100"}`}
    ><Icon name={icon} className="h-4 w-4" /><span className="whitespace-nowrap">{label}</span></button>
  )

  /** Header shown only when a panel is a full-screen sheet on a phone. */
  const sheetBar = (title: string) => (
    <div className="sticky top-0 z-10 flex items-center justify-between border-b border-neutral-200 bg-surface px-3 py-2 lg:hidden">
      <span className="text-sm font-semibold">{title}</span>
      <button onClick={() => setPane(null)} aria-label="Close panel" title="Close" className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800">
        <Icon name="close" className="h-5 w-5" />
      </button>
    </div>
  )

  const navBtn = (id: "code" | "stage" | "data", label: string, icon: IconName) => {
    const active = id === "code" ? pane === null : pane === id
    return (
      <button
        onClick={() => setPane(id === "code" ? null : id)}
        aria-current={active ? "page" : undefined}
        aria-label={id === "code" ? "Editor" : id === "stage" ? "Stage and sprites" : "Variables and blocks"}
        className={`flex flex-1 flex-col items-center gap-0.5 py-1.5 text-[11px] font-medium ${active ? "text-violet-700" : "text-neutral-500 hover:text-neutral-800"}`}
      ><Icon name={icon} className="h-5 w-5" />{label}</button>
    )
  }

  return (
    <div
      className="flex h-[100dvh] flex-col overflow-hidden bg-neutral-50"
      // Keep the toolbar and the side panels below the phone's status bar and
      // beside a notch: the page draws edge-to-edge, so without these bars sit
      // on top of the app (0 on desktop, where the insets do not exist). The
      // full-screen phone sheets start at the same inset instead of padding
      // their scroll area by it, so scrolled content can never paint over the
      // status bar through a transparent strip.
      style={{
        height: "var(--app-h, 100dvh)",
        paddingTop: "var(--safe-top)",
        paddingRight: "var(--safe-right)",
        paddingLeft: "var(--safe-left)",
      }}
    >
    <BootLoader visible={booting} onDismiss={() => setBooting(false)} />
      <Toolbar dark={dark} onToggleDark={() => setDark(d => !d)} onOpen={openProject} onDownload={download} onExample={example} projectName={projectName} canUndo={canUndo} canRedo={canRedo} onUndo={() => step("undo")} onRedo={() => step("redo")} onNew={newProject} onBackpack={() => setBackpackOpen(o => !o)} onProjects={() => setProjectsOpen(true)} onAssets={() => { setAssetLibraryFilter(undefined); setAssetLibraryOpen(true) }} onSnippets={() => setSnippetsOpen(true)} onVersions={() => setVersionsOpen(true)} onExportHtml={exportHtml} />
      <CompilerLoader visible={compiling} status={compilerStatus} onDismiss={dismissLoader} />
      {backpackOpen && (
        <BackpackPanel
          target={target}
          onClose={() => setBackpackOpen(false)}
          onPlace={dropBackpack}
          onSaved={text => player.current?.info(text)}
        />
      )}
      <div className="flex min-h-0 flex-1">
        <aside
          className={pane === "data"
            ? "fixed inset-x-0 bottom-0 top-[var(--safe-top)] z-30 flex flex-col overflow-auto overscroll-contain bg-surface lg:static lg:z-auto lg:block lg:w-64 lg:shrink-0 lg:border-r lg:border-neutral-200"
            : "hidden lg:block lg:w-64 lg:shrink-0 lg:overflow-auto lg:border-r lg:border-neutral-200 lg:bg-surface"}
        >
          {sheetBar("Variables & blocks")}
          <div className="pb-20 lg:pb-0">
            <DataPanel
              isStage={target.isStage}
              globalVars={project.globalVars} localVars={target.vars}
              globalLists={project.globalLists} localLists={target.lists}
              custom={defs.custom}
              onAdd={addName} onRemove={removeName} onNewBlock={newBlock}
              monitored={monitored} onMonitor={toggleMonitor}
            />
          </div>
        </aside>
        <main className="flex min-w-0 flex-1 flex-col border-neutral-200 bg-surface pb-[var(--bottom-space)] lg:border-r lg:pb-0">
          <div className="flex overflow-x-auto border-b border-neutral-200">
            {tabBtn("code", `Code — ${target.name}`, "code")}
            {tabBtn("costumes", target.isStage ? "Backdrops" : "Sprite editor", "brush")}
            {tabBtn("sounds", "Sounds", "speaker")}
          </div>
          <div className="min-h-0 flex-1">
            <div className={tab === "code" ? "h-full" : "hidden"}>
              <Editor ref={editorRef} doc={target.code} docKey={`${target.id}:${rev}`} defs={defs} dark={dark} onChange={setCode} check={checkSyntax} />
            </div>
            {tab === "costumes" && (
              <CostumesTab
                key={target.id} target={target}
                onCostumes={(costumes: Costume[]) => edit(target.id, t => ({ ...t, costumes }))}
                onSaveToBackpack={c => saveToBackpack({ kind: "costume", name: c.name, costume: c })}
                onDropBackpack={item => dropBackpack(item, "costumes")}
                onOpenLibrary={() => { setAssetLibraryFilter(target.isStage ? "backdrop" : "costume"); setAssetLibraryOpen(true) }}
              />
            )}
            {tab === "sounds" && (
              <SoundsTab
                key={target.id} sounds={target.sounds}
                onChange={(sounds: Sound[]) => edit(target.id, t => ({ ...t, sounds }))}
                onSaveToBackpack={s => saveToBackpack({ kind: "sound", name: s.name, sound: s })}
                onDropBackpack={item => dropBackpack(item, "sounds")}
                onOpenLibrary={() => { setAssetLibraryFilter("sound"); setAssetLibraryOpen(true) }}
              />
            )}
          </div>
        </main>
        <aside
          className={pane === "stage"
            ? `fixed inset-x-0 bottom-0 top-[var(--safe-top)] ${stageFs ? "z-50" : "z-30"} flex flex-col overflow-auto overscroll-contain bg-neutral-50 lg:static lg:z-auto lg:block ${stageSmall ? "lg:w-[340px]" : "lg:w-[510px]"} lg:shrink-0 lg:overflow-auto lg:bg-transparent lg:p-3`
            : `hidden lg:block ${stageSmall ? "lg:w-[340px]" : "lg:w-[510px]"} lg:shrink-0 lg:overflow-auto lg:p-3`}
        >
          {sheetBar("Stage & sprites")}
          <div className="p-3 pb-20 lg:p-0 lg:pb-0">
            <Player ref={player} onReady={showStage} onRun={run} onFullscreen={setStageFs} watchers={watchers} smallStage={stageSmall} onToggleSmallStage={() => setStageSmall(v => !v)} middle={<SpriteInfo target={target} onPatch={patchTarget} onDelete={target.isStage ? undefined : () => deleteSprite(target.id)} />} />
            <SpriteSelector
              targets={project.targets} selected={target.id}
              onSelect={pickSprite} onAdd={addSprite} onUpload={uploadSprite} onDelete={deleteSprite}
              onDuplicate={duplicateSprite} onLayer={moveLayer}
              onDropBackpack={item => dropBackpack(item, "sprites")}
              onOpenLibrary={() => { setAssetLibraryFilter("sprite"); setAssetLibraryOpen(true) }}
            />
          </div>
        </aside>
      </div>
      <nav aria-label="Panels" className={`fixed inset-x-0 bottom-0 z-40 border-t border-neutral-200 bg-surface pb-[var(--safe-bottom)] lg:hidden ${stageFs ? "hidden" : "flex"}`}>
        {navBtn("code", "Code", "code")}
        {navBtn("stage", "Stage", "playTri")}
        {navBtn("data", "Variables", "group")}
      </nav>
      {projectsOpen && (
        <ProjectsDialog
          current={project} currentName={projectName} recent={recent}
          onOpen={openSaved} onSave={saveToList} onDuplicate={duplicateRecent} onDelete={deleteRecent}
          onClose={() => setProjectsOpen(false)}
        />
      )}
      {assetLibraryOpen && (
        <AssetLibraryDialog
          kindFilter={assetLibraryFilter}
          onAdd={addAsset}
          onClose={() => { setAssetLibraryOpen(false); setAssetLibraryFilter(undefined) }}
        />
      )}
      {paletteOpen && <CommandPalette commands={commands} onClose={() => setPaletteOpen(false)} />}
      {snippetsOpen && (
        <SnippetsDialog
          currentCode={target.code}
          onInsert={code => { editorRef.current?.insert(code); player.current?.info("Inserted snippet.") }}
          onClose={() => setSnippetsOpen(false)}
        />
      )}
      {versionsOpen && (
        <VersionsDialog
          current={project}
          currentName={projectName}
          onRestore={(p, name) => { resetProject(p); setProjectName(name); setSelId((p.targets.find((t: any) => !t.isStage) ?? p.targets[0]).id); setRev(r => r + 1); setTab("code"); player.current?.info(`Restored “${name}”.`) }}
          onClose={() => setVersionsOpen(false)}
        />
      )}
    </div>
  )
}
