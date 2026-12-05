#!/usr/bin/env node
/**
 * `npm test`: bundle the TypeScript tests in test/ with esbuild (already a dev dependency, so nothing
 * new is installed) and run them on Node's built-in test runner (node:test). Each test file is bundled
 * as one ES module with the project's own imports inlined, so the tests exercise the real compiler.
 */
import { build } from "esbuild"
import { spawnSync } from "node:child_process"
import { readdirSync, rmSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const testDir = join(root, "test")
const outDir = join(root, ".test-build")

const files = readdirSync(testDir).filter(f => f.endsWith(".test.ts")).sort()
if (!files.length) {
  console.error("npm test: no *.test.ts files in test/")
  process.exit(1)
}

rmSync(outDir, { recursive: true, force: true })
try {
  await build({
    entryPoints: files.map(f => join(testDir, f)),
    outdir: outDir,
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node18",
    sourcemap: "inline",
    logLevel: "warning",
  })
} catch {
  console.error("npm test: could not build the tests (see the esbuild error above)")
  process.exit(1)
}

const run = spawnSync(
  process.execPath,
  ["--test", ...files.map(f => join(outDir, f.replace(/\.ts$/, ".js")))],
  { cwd: root, stdio: "inherit" },
)
if (run.error) {
  console.error(`npm test: could not start node --test: ${run.error.message}`)
  process.exit(1)
}
process.exit(run.status ?? 1)
