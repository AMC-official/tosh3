/**
 * A tiny fuzzy matcher for the command palette: subsequence matching with a few sensible
 * bonuses, so `run` finds “Run project” and `dp` still finds “Download project”.
 */
export interface FuzzyMatch {
  score: number
  /** Indices of the matched characters in the candidate text, for highlighting. */
  indices: number[]
}

const WORD_START = /[\s\-_/.:]/

/** Greedy scan from `start`, adding bonuses for consecutive characters and word starts. */
function scanFrom(q: string, t: string, text: string, start: number): FuzzyMatch | null {
  const indices: number[] = []
  let score = 0
  let last = -2
  let qi = 0
  for (let i = start; i < t.length && qi < q.length; i++) {
    if (t[i] !== q[qi]) continue
    indices.push(i)
    score += 10
    if (i === last + 1) score += 6
    if (i === 0) score += 8
    else if (WORD_START.test(text[i - 1])) score += 5
    last = i
    qi++
  }
  return qi === q.length ? { score, indices } : null
}

/**
 * Matches `query` against `text` as a case-insensitive subsequence and keeps the best-scoring
 * run: consecutive characters, word starts and a prefix score higher, long gaps lower.
 * Returns null when any query character is missing.
 */
export function fuzzyMatch(query: string, text: string): FuzzyMatch | null {
  const q = query.trim().toLowerCase()
  if (!q) return { score: 0, indices: [] }
  const t = text.toLowerCase()
  let best: FuzzyMatch | null = null
  // Try every place the first character occurs: a later word start (“Show sprites” for `sp`)
  // often scores better than an earlier stray letter.
  for (let start = 0; start < t.length; start++) {
    if (t[start] !== q[0]) continue
    const found = scanFrom(q, t, text, start)
    if (!found) continue
    // Tight matches beat ones scattered across a long label.
    const span = found.indices[found.indices.length - 1] - found.indices[0] + 1
    let score = found.score - Math.min(30, span - q.length)
    if (t.startsWith(q)) score += 15
    if (t === q) score += 25
    if (!best || score > best.score) best = { score, indices: found.indices }
  }
  return best
}
