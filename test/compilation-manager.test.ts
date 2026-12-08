/**
 * CompilationManager: debounce, cancellation, result routing and worker syntax checks.
 * A stub Worker stands in for the real worker so the logic is tested without a browser.
 */
import { test } from "node:test"
import assert from "node:assert/strict"
import { CompilationManager, type WorkerLike, type WorkerResponse } from "../src/compiler/CompilationManager"
import type { Project } from "../src/project/model"

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
const project = {} as Project
const scope = { vars: [], lists: [] }

class FakeWorker implements WorkerLike {
  sent: any[] = []
  terminated = false
  onmessage: ((event: { data: WorkerResponse }) => void) | null = null
  onerror: ((event: unknown) => void) | null = null
  postMessage(message: any) { this.sent.push(message) }
  terminate() { this.terminated = true }
  reply(id: number, result: any) { this.onmessage?.({ data: { type: "result", id, result } }) }
  answerCheck(id: number, issues: any[]) { this.onmessage?.({ data: { type: "checkResult", id, issues } }) }
}

test("debounces: only the newest project reaches the worker", async () => {
  const worker = new FakeWorker()
  const manager = new CompilationManager(() => worker)

  const first = manager.compile(project, { debounceMs: 10 })
  const second = manager.compile(project, { debounceMs: 10 })
  assert.equal(manager.getState().status, "queued")

  const dropped = await first
  assert.equal(dropped.ok, false)
  assert.equal(dropped.cancelled, true)

  await sleep(30)
  assert.equal(worker.sent.length, 1, "the debounced compile runs once")
  assert.equal(worker.sent[0].type, "compile")
  assert.equal(manager.getState().status, "compiling")

  worker.reply(worker.sent[0].id, { ok: true, buffer: new ArrayBuffer(4) })
  const built = await second
  assert.equal(built.ok, true)
  assert.equal(manager.getState().status, "complete")
  assert.equal(manager.getState().isCompiling, false)
})

test("a newer compile cancels the running one and ignores its late reply", async () => {
  const worker = new FakeWorker()
  const manager = new CompilationManager(() => worker)

  const first = manager.compile(project, { debounceMs: 0 })
  const firstId = worker.sent[0].id
  const second = manager.compile(project, { debounceMs: 0 })

  assert.deepEqual(worker.sent[1], { type: "cancel", id: firstId })
  assert.equal(worker.sent[2].type, "compile")
  assert.notEqual(worker.sent[2].id, firstId)

  const stale = await first
  assert.equal(stale.ok, false)
  assert.equal(stale.cancelled, true)

  worker.reply(firstId, { ok: true, buffer: new ArrayBuffer(1) })
  assert.equal(manager.getState().status, "compiling", "a stale reply does not change the newer status")

  worker.reply(worker.sent[2].id, { ok: false, error: "boom" })
  const failed = await second
  assert.equal(failed.ok, false)
  assert.equal(manager.getState().status, "error")
  assert.equal(manager.getState().error, "boom")
})

test("cancel() drops a queued compile and reports idle", async () => {
  const worker = new FakeWorker()
  const manager = new CompilationManager(() => worker)

  const pending = manager.compile(project, { debounceMs: 10 })
  manager.cancel()
  assert.equal(manager.getState().status, "idle")
  assert.equal((await pending).cancelled, true)

  await sleep(30)
  assert.equal(worker.sent.length, 0, "the cancelled compile never starts")
})

test("syntax checks run on the worker and the newest one wins", async () => {
  const worker = new FakeWorker()
  const manager = new CompilationManager(() => worker)

  const first = manager.check("say hi", scope)
  const firstId = worker.sent[0].id
  assert.equal(worker.sent[0].type, "check")
  assert.equal(worker.sent[0].text, "say hi")

  const second = manager.check("say", scope)
  const secondId = worker.sent[2].id
  assert.deepEqual(worker.sent[1], { type: "cancel", id: firstId })
  assert.equal(await first, null, "a replaced check resolves null")

  // A reply for a check nobody waits for any more must not touch the newer one.
  worker.answerCheck(firstId, [{ line: 9, message: "stale" }])
  worker.answerCheck(secondId, [{ line: 1, message: "boom" }])
  assert.deepEqual(await second, [{ line: 1, message: "boom" }])
  assert.equal(manager.getState().status, "idle", "checking does not report a build")
})

test("checking falls back to this thread when no worker can be created", async () => {
  const manager = new CompilationManager(() => { throw new Error("no worker") })
  const issues = await manager.check("when green flag clicked\n  move ((\n", scope)
  assert.ok(issues, "the check still answers")
  assert.equal(issues!.length, 1)
  assert.equal(issues![0].line, 2)
  await manager.check("", scope).then(list => assert.deepEqual(list, []))
})
