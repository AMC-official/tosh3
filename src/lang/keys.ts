/**
 * Spoken names for keyboard keys.
 *
 * `event_whenkeypressed` and `sensing_keypressed` store exactly one character (or one of
 * "space", "any", "up arrow", …), so `when semicolon key pressed` has to become ";" before the
 * project is written. Anything not in this table passes through unchanged, which covers single
 * letters, digits and punctuation typed directly (`when ? key pressed`).
 */
export const KEY_WORDS: Record<string, string> = {
  semicolon: ";",
  colon: ":",
  comma: ",",
  period: ".",
  dot: ".",
  slash: "/",
  backslash: "\\",
  question: "?",
  questionmark: "?",
  exclamation: "!",
  exclamationmark: "!",
  bang: "!",
  dash: "-",
  hyphen: "-",
  minus: "-",
  equals: "=",
  equal: "=",
  plus: "+",
  star: "*",
  asterisk: "*",
  percent: "%",
  dollar: "$",
  hash: "#",
  at: "@",
  ampersand: "&",
  pipe: "|",
  tilde: "~",
  caret: "^",
  underscore: "_",
  apostrophe: "'",
  quote: "'",
}

/** The Scratch key name for whatever the source said (`semicolon` -> `;`, `SPACE` -> `space`). */
export function keyOf(value: string): string {
  const t = value.trim()
  if (!t) return ""
  const low = t.toLowerCase()
  if (low === "space" || low === "any") return low
  if (low === "up arrow" || low === "down arrow" || low === "left arrow" || low === "right arrow") return low
  if (low === "enter" || low === "return") return "enter"
  // "question mark" / "exclamation mark" are two source words but one table entry
  const joined = low.replace(/\s+/g, "")
  return KEY_WORDS[low] ?? KEY_WORDS[joined] ?? t
}
