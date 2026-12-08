import { useCallback, useEffect, useRef, useState } from "react"
import { CompilationManager, type CompileOptions, type CompileState } from "./CompilationManager"
import type { BuildResult } from "./sb3"
import type { Project } from "../project/model"
import type { CheckScope, SyntaxIssue } from "../lang/check"

export interface UseCompilation extends CompileState {
  /** Compile a project on the worker thread. A newer call cancels the one before it. */
  compile(project: Project, options?: CompileOptions): Promise<BuildResult>
  /** Parse code for the editor's live syntax check on the worker; `null` when a newer check replaced it. */
  check(text: string, scope: CheckScope): Promise<SyntaxIssue[] | null>
  cancel(): void
  cancelCheck(): void
}

const IDLE: CompileState = { status: "idle", result: null, error: null, isCompiling: false }

/**
 * React binding for `CompilationManager`: one manager per component, disposed on unmount.
 * It exposes the live status (`idle` | `queued` | `compiling` | `complete` | `error`) next to the
 * promise-returning `compile`, so callers can either await a build or just watch the status.
 * `check` shares the same worker for the editor's syntax squiggles.
 */
export function useCompilation(): UseCompilation {
  const ref = useRef<CompilationManager | null>(null)
  const manager = () => (ref.current ??= new CompilationManager())
  const [state, setState] = useState<CompileState>(IDLE)

  useEffect(() => {
    const current = manager()
    const unsubscribe = current.subscribe(setState)
    return () => {
      unsubscribe()
      current.dispose()
      ref.current = null
    }
  }, [])

  const compile = useCallback(
    (project: Project, options?: CompileOptions) => manager().compile(project, options),
    [],
  )
  const check = useCallback(
    (text: string, scope: CheckScope) => manager().check(text, scope),
    [],
  )
  const cancel = useCallback(() => manager().cancel(), [])
  const cancelCheck = useCallback(() => manager().cancelCheck(), [])

  return { ...state, compile, check, cancel, cancelCheck }
}
