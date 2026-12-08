import type { Project } from "../project/model"
import { checkSyntax, type CheckScope, type SyntaxIssue } from "../lang/check"
import { buildSb3, type BuildResult } from "./sb3"

export type CompileStatus = "idle" | "queued" | "compiling" | "complete" | "error"

export interface CompileState {
  status: CompileStatus
  /** The last successful build, if any. */
  result: BuildResult | null
  error: string | null
  isCompiling: boolean
}

export interface CompileOptions {
  /** Compile this long after the last call; 0 compiles right away. */
  debounceMs?: number
  /** Preview mode: scripts that do not parse are skipped instead of failing the whole build. */
  preview?: boolean
}

export type WorkerRequest =
  | { type: "compile"; id: number; project: Project; preview: boolean }
  /** The editor's live syntax check: same parser, off the main thread. */
  | { type: "check"; id: number; text: string; vars: string[]; lists: string[] }
  | { type: "cancel"; id: number }

export type CompileResponse = { type: "result"; id: number; result: BuildResult }
export type CheckResponse = { type: "checkResult"; id: number; issues: SyntaxIssue[] }
export type WorkerResponse = CompileResponse | CheckResponse

/** The part of a `Worker` this manager uses; tests pass a stub instead. */
export interface WorkerLike {
  postMessage(message: any, transfer?: Transferable[]): void
  terminate(): void
  onmessage: ((event: { data: WorkerResponse }) => void) | null
  onerror: ((event: unknown) => void) | null
}

/** What a superseded compile resolves with, so callers can tell it apart from a real failure. */
const CANCELLED: BuildResult = { ok: false, error: "Compilation replaced by a newer one", cancelled: true }

const defaultWorker = (): WorkerLike =>
  // The manager only ever reads `event.data`, so a narrow event shape is enough.
  new Worker(new URL("./compiler.worker.ts", import.meta.url), { type: "module" }) as unknown as WorkerLike

/**
 * Debounced, cancellable compilation on a worker thread.
 *
 * Every `compile()` call supersedes the one before it: the queued job is dropped, the running job is
 * sent a `cancel` message and its promise resolves as cancelled. Results carry the job id, so a reply
 * that arrives after a newer job started is discarded instead of overwriting the newer status.
 *
 * `check()` uses the same worker for the editor's live syntax check: it is cancellable too, but keeps
 * its own state, so typing never makes the loader report a build.
 */
export class CompilationManager {
  private worker: WorkerLike | null = null
  private nextId = 1
  private timer: ReturnType<typeof setTimeout> | null = null
  private queued: number | null = null
  private active: number | null = null
  private waiters = new Map<number, (r: BuildResult) => void>()
  private activeCheck: number | null = null
  private checkWaiters = new Map<number, (issues: SyntaxIssue[] | null) => void>()
  private listeners = new Set<(state: CompileState) => void>()
  private state: CompileState = { status: "idle", result: null, error: null, isCompiling: false }

  constructor(private createWorker: () => WorkerLike = defaultWorker) {}

  getState = (): CompileState => this.state

  subscribe(listener: (state: CompileState) => void): () => void {
    this.listeners.add(listener)
    listener(this.state)
    return () => { this.listeners.delete(listener) }
  }

  /** Compile `project`; resolves with the build, or with `cancelled: true` when a newer call replaced it. */
  compile(project: Project, { debounceMs = 300, preview = false }: CompileOptions = {}): Promise<BuildResult> {
    this.clearTimer()
    this.dropQueued()
    this.cancelActive()
    const id = this.nextId++
    const done = new Promise<BuildResult>(resolve => this.waiters.set(id, resolve))
    if (debounceMs > 0) {
      this.queued = id
      this.set({ status: "queued", isCompiling: true, error: null })
      this.timer = setTimeout(() => {
        this.timer = null
        this.queued = null
        this.start(id, project, preview)
      }, debounceMs)
    } else {
      this.start(id, project, preview)
    }
    return done
  }

  /**
   * Parse `text` on the worker for the editor's live syntax check.
   *
   * A newer call replaces the one before it: the running check is sent a `cancel` and its promise
   * resolves `null`, so a late reply cannot overwrite fresher squiggles. The compile status is left
   * alone — typing must not make the loader announce a build.
   */
  check(text: string, scope: CheckScope): Promise<SyntaxIssue[] | null> {
    this.cancelCheck()
    let worker: WorkerLike
    try {
      worker = this.ensureWorker()
    } catch {
      // No worker (blocked by a CSP, an old browser, a test): check here rather than not at all.
      return Promise.resolve(checkSyntax(text, scope))
    }
    const id = this.nextId++
    const done = new Promise<SyntaxIssue[] | null>(resolve => this.checkWaiters.set(id, resolve))
    this.activeCheck = id
    worker.postMessage({ type: "check", id, text, vars: scope.vars, lists: scope.lists } satisfies WorkerRequest)
    return done
  }

  /** Abandon the running syntax check; its promise resolves `null`. */
  cancelCheck(): void {
    if (this.activeCheck === null) return
    const id = this.activeCheck
    this.activeCheck = null
    try { this.worker?.postMessage({ type: "cancel", id } satisfies WorkerRequest) } catch { /* worker is gone */ }
    this.checkWaiters.get(id)?.(null)
    this.checkWaiters.delete(id)
  }

  /** Drop the queued compile and ask the worker to stop the running one. */
  cancel(): void {
    this.clearTimer()
    this.dropQueued()
    this.cancelActive()
    this.set({ status: "idle", isCompiling: false })
  }

  /** Stop the worker; it is recreated on the next compile. */
  dispose(): void {
    this.clearTimer()
    this.dropQueued()
    this.cancelActive()
    this.cancelCheck()
    this.worker?.terminate()
    this.worker = null
    this.listeners.clear()
    this.active = null
  }

  private start(id: number, project: Project, preview: boolean): void {
    this.active = id
    this.set({ status: "compiling", isCompiling: true, error: null })
    let worker: WorkerLike
    try {
      worker = this.ensureWorker()
    } catch {
      // No worker available (blocked by a CSP, an old browser, a test): fall back to this thread.
      this.runHere(id, project, preview)
      return
    }
    worker.postMessage({ type: "compile", id, project, preview } satisfies WorkerRequest)
  }

  private ensureWorker(): WorkerLike {
    if (this.worker) return this.worker
    const worker = this.createWorker()
    worker.onmessage = e => this.onMessage(e.data)
    worker.onerror = () => {
      this.worker?.terminate()
      this.worker = null
      this.fail(this.active, "The compiler worker stopped unexpectedly")
    }
    this.worker = worker
    return worker
  }

  private runHere(id: number, project: Project, preview: boolean): void {
    buildSb3(project, { preview })
      .then(result => this.onResult({ type: "result", id, result }))
      .catch(e => this.fail(id, String(e?.message ?? e)))
  }

  private onMessage(msg: WorkerResponse): void {
    if (!msg || typeof msg !== "object") return
    if (msg.type === "checkResult") this.onCheckResult(msg)
    else if (msg.type === "result") this.onResult(msg)
  }

  private onCheckResult(msg: CheckResponse): void {
    if (msg.id === this.activeCheck) this.activeCheck = null
    const resolve = this.checkWaiters.get(msg.id)
    this.checkWaiters.delete(msg.id)
    // A superseded check has no waiter left; its late issues are simply dropped.
    resolve?.(msg.issues)
  }

  private onResult(msg: CompileResponse): void {
    if (!msg || msg.type !== "result") return
    const resolve = this.waiters.get(msg.id)
    // A reply from a job that has already been replaced must not touch the newer status.
    if (msg.id !== this.active) {
      resolve?.(CANCELLED)
      this.waiters.delete(msg.id)
      return
    }
    this.active = null
    const result = msg.result
    if (result.ok) this.set({ status: "complete", result, error: null, isCompiling: false })
    else if (result.cancelled) this.set({ status: "idle", isCompiling: false })
    else this.set({ status: "error", result: null, error: result.error, isCompiling: false })
    resolve?.(result)
    this.waiters.delete(msg.id)
  }

  private fail(id: number | null, message: string): void {
    if (id !== null && id === this.active) this.active = null
    this.set({ status: "error", result: null, error: message, isCompiling: false })
    if (id === null) return
    this.waiters.get(id)?.({ ok: false, error: message })
    this.waiters.delete(id)
  }

  private cancelActive(): void {
    if (this.active === null) return
    const id = this.active
    this.active = null
    try { this.worker?.postMessage({ type: "cancel", id } satisfies WorkerRequest) } catch { /* worker is gone */ }
    this.waiters.get(id)?.(CANCELLED)
    this.waiters.delete(id)
  }

  private dropQueued(): void {
    if (this.queued === null) return
    const id = this.queued
    this.queued = null
    this.waiters.get(id)?.(CANCELLED)
    this.waiters.delete(id)
  }

  private clearTimer(): void {
    if (this.timer === null) return
    clearTimeout(this.timer)
    this.timer = null
  }

  private set(patch: Partial<CompileState>): void {
    this.state = { ...this.state, ...patch }
    for (const listener of this.listeners) listener(this.state)
  }
}
