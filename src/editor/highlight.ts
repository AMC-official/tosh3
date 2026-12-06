/**
 * Grammar-driven syntax colours, independent of CodeMirror.
 *
 * Each line is lexed with the real Moo lexer and matched against the block patterns derived
 * from the Nearley grammar, so colours follow what the grammar accepts (category per block:
 * motion, looks, control...). The editor decorates ranges with these classes, and block
 * previews (help, custom-block lists) render the same classes, so both always agree.
 */
import type { CustomDef } from "../lang/defs"
import lexer from "../lang/lexer.js"
import { byFirst, type Item, type Pattern } from "../lang/grammar-info"

/** `color` is set on colour literals and carries the literal's own text (`#rgb` / `#rrggbb`). */
export interface Span { from: number; to: number; cls: string; color?: string }
export interface HighlightScope { vars: string[]; lists: string[]; custom: CustomDef[] }

interface Tok { type: string; text: string; offset: number }
const WORD = new Set(["symbol", "iden"])
const INFIX = new Set(["+", "-", "*", "/", "=", "mod", "and", "or", "contains"])

/** Allowed words for menu-valued gaps, so the highlighter can tell ambiguous blocks apart. */
const LOOKS_EFFECTS = new Set(["color", "fisheye", "whirl", "pixelate", "mosaic", "brightness", "ghost"])
const SOUND_EFFECTS = new Set(["pitch", "pan", "_"])
const MENU_VALUES: Record<string, (toks: Tok[]) => boolean> = {
  m_effect: toks => toks.length === 1 && LOOKS_EFFECTS.has(toks[0].text),
  m_soundEffect: toks => toks.length === 1 && SOUND_EFFECTS.has(toks[0].text),
}

function tokenize(text: string): Tok[] {
  const out: Tok[] = []
  try {
    lexer.reset(text)
    let t: any
    while ((t = lexer.next())) out.push({ type: t.type, text: t.text, offset: t.offset })
  } catch { /* keep what we have */ }
  return out
}

function match(w: Tok[], i: number, p: Pattern) {
  const lits: number[] = []
  const gaps: [number, number][] = []
  let pos = i
  for (let k = 0; k < p.items.length; k++) {
    const it = p.items[k]
    if (it.lit !== undefined) {
      if (pos >= w.length || w[pos].text !== it.lit) return null
      lits.push(pos++)
    } else {
      const next = p.items[k + 1].lit! // trailing gaps were removed
      let j = pos + 1
      while (j < w.length && j <= pos + 12 && w[j].text !== next) j++
      if (j >= w.length || w[j].text !== next) return null
      // validate menu-valued gaps so ambiguous blocks (e.g. pitch vs. color effect)
      // colour according to the actual menu word instead of the first matching rule
      const nt = (p.items[k] as any).nt
      if (nt && MENU_VALUES[nt] && !MENU_VALUES[nt](w.slice(pos, j))) return null
      gaps.push([pos, j])
      pos = j
    }
  }
  return { lits, gaps }
}

export function customPatterns(defs: HighlightScope): Map<string, Pattern[]> {
  const m = new Map<string, Pattern[]>()
  for (const d of defs.custom) {
    const items: Item[] = []
    for (const p of d.parts) {
      if ("w" in p) items.push({ lit: p.w })
      else if (!items.length || !items[items.length - 1].gap) items.push({ gap: true })
    }
    while (items.length && items[items.length - 1].gap) items.pop()
    const pat: Pattern = { cat: "custom", items, tpl: "", mouth: false, elseMouth: false, statement: true }
    const k = items[0].lit!
    m.set(k, [...(m.get(k) ?? []), pat])
  }
  return m
}

/** Class names for one line of Tosh, as `{from, to, cls}` ranges relative to `base`. */
export function highlightLine(
  text: string,
  scope: HighlightScope = { vars: [], lists: [], custom: [] },
  base = 0,
  custom: Map<string, Pattern[]> = customPatterns(scope),
): Span[] {
  const out: Span[] = []
  const w = tokenize(text).filter(t => t.type !== "WS" && t.type !== "NL")
  const cls: (string | null)[] = w.map(t =>
    t.type === "string" ? "tosh-string"
    : t.type === "number" || t.type === "color" ? "tosh-number"
    : t.type === "comment" ? "tosh-comment"
    : t.type === "ERROR" ? "tosh-error" : null)

  if (w.length && (w[0].text === "end" || w[0].text === "else")) cls[0] = "tosh-control"
  if (w.length && w[0].text === "define")
    w.forEach((t, i) => { if (WORD.has(t.type)) cls[i] = "tosh-custom" }) // whole header, incl. (params)

  const pending: { gaps: [number, number][]; cat: string }[] = []
  for (let i = 0; i < w.length; i++) {
    let best: { m: NonNullable<ReturnType<typeof match>>; p: Pattern } | null = null
    for (const p of [...(byFirst.get(w[i].text) ?? []), ...(custom.get(w[i].text) ?? [])]) {
      const m = match(w, i, p)
      if (m && (!best || m.lits.length > best.m.lits.length)) best = { m, p }
    }
    if (!best) continue
    for (const k of best.m.lits) if (!cls[k]) cls[k] = "tosh-" + best.p.cat
    pending.push({ gaps: best.m.gaps, cat: best.p.cat })
  }
  // menu words between a block's literals (e.g. `right` in `turn right 15 degrees`)
  for (const { gaps, cat } of pending)
    for (const [a, b] of gaps)
      if (b - a <= 4) for (let t = a; t < b; t++) if (!cls[t] && WORD.has(w[t].type) && !INFIX.has(w[t].text) && w[t].text !== "?") cls[t] = "tosh-" + cat
  // variable / list names and custom-block parameters
  const vars = new Set([...scope.vars, ...scope.custom.flatMap(d => d.parts.flatMap(p => ("p" in p ? [p.p] : [])))])
  const lists = new Set(scope.lists)
  w.forEach((t, i) => {
    if (cls[i] || !WORD.has(t.type)) return
    if (vars.has(t.text)) cls[i] = "tosh-variable"
    else if (lists.has(t.text)) cls[i] = "tosh-list"
  })
  // infix operators and spaced < >
  for (let t = 1; t < w.length; t++) {
    if (cls[t]) continue
    const tk = w[t]
    const spaced = text[tk.offset - 1] === " " && text[tk.offset + 1] === " "
    if (((INFIX.has(tk.text) || tk.text === "?") && WORD.has(tk.type)) || ((tk.type === "langle" || tk.type === "rangle") && spaced))
      cls[t] = "tosh-operators"
  }
  w.forEach((t, i) => {
    if (!cls[i]) return
    // colour literals carry their value so the editor can show the colour itself
    out.push({ from: base + t.offset, to: base + t.offset + t.text.length, cls: cls[i]!, color: t.type === "color" ? t.text : undefined })
  })
  return out
}
