/**
 * The compiler's worker thread. Receives whole projects, compiles them with the same `buildSb3` the
 * main thread used to call, and posts the `.sb3` buffer back (transferred, not copied).
 *
 * It also runs the editor's live syntax check, so typing never feeds nearley on the main thread. A
 * `cancel` message marks a job as aborted; `buildSb3` checks that flag between targets, so a
 * superseded compile stops at the next await instead of finishing work nobody wants.
 */
import { checkSyntax, type SyntaxIssue } from "../lang/check"
import { buildSb3, type BuildResult } from "./sb3"
import { projectToText, diffLines } from "../project/diff"
import type { CheckResponse, WorkerRequest, WorkerResponse } from "./CompilationManager"
import type { Project } from "../project/model"

const scope = self as unknown as {
  postMessage(message: unknown, transfer?: Transferable[]): void
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null
}

const cancelled = new Set<number>()

scope.onmessage = async (event) => {
  const msg = event.data
  if (!msg || typeof msg !== "object") return
  if (msg.type === "cancel") {
    cancelled.add(msg.id)
    return
  }

  if (msg.type === "check") {
    // The check itself cannot be interrupted mid-parse, so just forget a cancel that got here first.
    cancelled.delete(msg.id)
    let issues: SyntaxIssue[]
    try {
      issues = checkSyntax(msg.text, { vars: msg.vars, lists: msg.lists })
    } catch (e: any) {
      // Always answer, or the editor would keep waiting on a check that will never come back.
      issues = [{ line: 1, message: String(e?.message ?? e) }]
    }
    const check: CheckResponse = { type: "checkResult", id: msg.id, issues }
    scope.postMessage(check)
    return
  }

  if (msg.type === "diff") {
    try {
      const oldText = projectToText(msg.oldProject as Project)
      const newText = projectToText(msg.newProject as Project)
      const lines = diffLines(oldText, newText)
      scope.postMessage({ type: "diffResult", id: msg.id, lines })
    } catch (e: any) {
      scope.postMessage({ type: "diffResult", id: msg.id, lines: [] })
    }
    return
  }

  if (msg.type !== "compile") return

  const { id, project, preview } = msg
  const signal = { get aborted() { return cancelled.has(id) } }
  let result: BuildResult
  try {
    result = await buildSb3(project, { preview, signal })
  } catch (e: any) {
    result = { ok: false, error: String(e?.message ?? e) }
  }
  cancelled.delete(id)

  const response: WorkerResponse = { type: "result", id, result }
  if (result.ok) scope.postMessage(response, [result.buffer])
  else scope.postMessage(response)
}
