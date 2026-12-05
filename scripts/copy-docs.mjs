import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const src = resolve(root, "docs");
const dst = resolve(root, "dist", "docs");

if (!existsSync(src)) {
  console.warn("copy-docs: docs/ not found, skipping");
  process.exit(0);
}
mkdirSync(dirname(dst), { recursive: true });
cpSync(src, dst, { recursive: true });
console.log("copy-docs: copied docs/ -> dist/docs/");
