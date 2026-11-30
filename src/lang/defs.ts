/** Custom-block definitions are found with a cheap pre-pass so the grammar can be extended before parsing. */
export type DefPart = { w: string } | { p: string }
export interface CustomDef { parts: DefPart[]; proccode: string }

export const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/

export const procCode = (parts: DefPart[]): string => parts.map(p => ("w" in p ? p.w : "%s")).join(" ")
export const paramsOf = (parts: DefPart[]): string[] => parts.flatMap(p => ("p" in p ? [p.p] : []))

const HEADER = /^\s*define\s+(.+?)\s*(?:\/\/.*)?$/
const PART = /\(\s*([A-Za-z_]\w*)\s*\)|([A-Za-z_][\w'.,:-]*)/g

export function parseHeader(text: string): DefPart[] | null {
  const parts: DefPart[] = []
  for (const m of text.matchAll(PART)) parts.push(m[1] ? { p: m[1] } : { w: m[2] })
  return parts.length && "w" in parts[0] ? parts : null // must start with a word
}

export function scanDefines(code: string): CustomDef[] {
  const out: CustomDef[] = []
  for (const line of code.split("\n")) {
    const m = HEADER.exec(line)
    const parts = m && parseHeader(m[1])
    if (parts) out.push({ parts, proccode: procCode(parts) })
  }
  return out
}
