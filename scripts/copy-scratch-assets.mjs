// package.json: "postinstall" and "predev" run this. Re-run by hand any time: node scripts/copy-scratch-assets.mjs
import { copyFileSync, cpSync, mkdirSync, existsSync } from "node:fs"

mkdirSync("public/vendor", { recursive: true })

const files = [
  ["node_modules/scratch-storage/dist/web/scratch-storage.js", "public/vendor/scratch-storage.js"],
  ["node_modules/scratch-vm/dist/web/scratch-vm.js", "public/vendor/scratch-vm.js"],
  ["node_modules/scratch-render/dist/web/scratch-render.js", "public/vendor/scratch-render.js"],
]
for (const [src, dest] of files) {
  if (!existsSync(src)) { console.warn(`[tosh3] missing ${src}`); continue }
  copyFileSync(src, dest)
}

// scratch-storage's web bundle hard-codes its public path as "/", so it spawns its asset
// fetch-worker from /chunks/. Serve that directory too, or the worker gets back the SPA's HTML.
const storageChunks = "node_modules/scratch-storage/dist/web/chunks"
if (existsSync(storageChunks)) cpSync(storageChunks, "public/chunks", { recursive: true })

// Packages that may not ship a browser bundle: use theirs if present, otherwise bundle the source with esbuild.
async function vendor(pkg, globalName, dest, optional) {
  const prebuilt = `node_modules/${pkg}/dist/web/${pkg}.js`
  if (existsSync(prebuilt)) { copyFileSync(prebuilt, dest); return }
  if (existsSync(dest)) return // already built
  let esbuild
  try { esbuild = await import("esbuild") } catch { console.warn(`[tosh3] esbuild not found; can't bundle ${pkg}`); return }
  for (const entry of [`node_modules/${pkg}/src/index.js`, `node_modules/${pkg}/dist/node/${pkg}.js`]) {
    if (!existsSync(entry)) continue
    try {
      await esbuild.build({
        entryPoints: [entry], bundle: true, format: "iife", globalName, platform: "browser",
        outfile: dest, logLevel: "silent", define: { "process.env.NODE_ENV": '"production"' },
      })
      console.log(`[tosh3] bundled ${entry} -> ${dest}`)
      return
    } catch (e) { console.warn(`[tosh3] could not bundle ${entry}: ${String(e.message).split("\n")[0]}`) }
  }
  if (!optional) console.warn(`[tosh3] ${pkg}: no usable build found`)
}
await vendor("scratch-audio", "AudioEngine", "public/vendor/scratch-audio.js", true) // optional: the stage has a built-in engine
await vendor("scratch-svg-renderer", "ScratchSVGRenderer", "public/vendor/scratch-svg-renderer.js", true) // only needed to open .sb2/.sb
console.log("[tosh3] vendor files ready")
