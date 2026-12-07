#!/usr/bin/env node
/**
 * Writes docs/blocks.html from the compiler's block tables, so the published coverage page can never
 * drift from what `npm test` verifies. Bundles the TypeScript with esbuild (already a dev dependency).
 */
import { build } from "esbuild"
import { writeFileSync } from "node:fs"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const tmp = mkdtempSync(join(tmpdir(), "tosh3-coverage-"))
try {
  const out = await build({
    stdin: {
      contents: `export { renderCoverageHtml } from "./src/compiler/coverage"`,
      resolveDir: root,
      sourcefile: "coverage-entry.ts",
      loader: "ts",
    },
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    target: "node18",
  })
  const file = join(tmp, "coverage.mjs")
  writeFileSync(file, out.outputFiles[0].text)
  const { renderCoverageHtml } = await import(pathToFileURL(file).href)
  writeFileSync(resolve(root, "docs", "blocks.html"), renderCoverageHtml())
  console.log("coverage-report: wrote docs/blocks.html")
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
