import { parseTosh } from "./parse"

/** One line the editor marks, with the message the status bar shows. */
export interface SyntaxIssue { line: number; message: string }

/** Names the parser must know about to read the code (the target's variables and lists). */
export interface CheckScope { vars: string[]; lists: string[] }

/**
 * The editor's live syntax check, kept free of editor imports so it can run on the compiler worker.
 *
 * Recovery means one bad line does not hide the rest: the issues are exactly the lines a run would
 * report, and an empty list is a clean file. Plain `{ line, message }` objects so the result can be
 * posted across the worker boundary as-is.
 */
export function checkSyntax(text: string, scope: CheckScope): SyntaxIssue[] {
  if (!text.trim()) return []
  const r = parseTosh(text, scope)
  return r.ok ? r.errors.map(e => ({ line: e.line, message: e.message })) : [{ line: r.line, message: r.error }]
}
