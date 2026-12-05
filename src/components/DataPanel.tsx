import { useState } from "react"
import { IDENT, parseHeader, type CustomDef } from "../lang/defs"
import { Icon } from "./Icons"
import ToshSnippet from "./ToshSnippet"

type Scope = "global" | "local"

interface Props {
  isStage: boolean
  globalVars: string[]
  localVars: string[]
  globalLists: string[]
  localLists: string[]
  custom: CustomDef[]
  onAdd(kind: "var" | "list", name: string, scope: Scope): void
  onRemove(kind: "var" | "list", name: string, scope: Scope): void
  onNewBlock(header: string): void
  /** Whether this variable is pinned onto the stage while the project runs. */
  monitored(name: string, scope: Scope): boolean
  onMonitor(name: string, scope: Scope): void
}

const btn = "rounded bg-neutral-200 px-2 py-0.5 text-xs hover:bg-neutral-300"

function NameList({ title, kind, g, l, isStage, taken, onAdd, onRemove, monitored, onMonitor }: {
  title: string; kind: "var" | "list"; g: string[]; l: string[]; isStage: boolean; taken: string[]
  onAdd: Props["onAdd"]; onRemove: Props["onRemove"]
  monitored: Props["monitored"]; onMonitor: Props["onMonitor"]
}) {
  const [name, setName] = useState("")
  const [err, setErr] = useState("")
  const add = (scope: Scope) => {
    const n = name.trim()
    if (!IDENT.test(n)) return setErr("Use letters, digits and _ (no spaces, can't start with a digit)")
    if (taken.includes(n)) return setErr(`"${n}" already exists`)
    onAdd(kind, n, scope)
    setName(""); setErr("")
  }
  const row = (n: string, scope: Scope) => {
    const shown = monitored(n, scope)
    return (
      <div key={scope + n} className="flex items-center justify-between rounded px-1 py-0.5 text-sm hover:bg-neutral-100">
        <span className={kind === "var" ? "text-orange-600" : "text-orange-700"}>{n}{scope === "local" && <span className="ml-1 text-xs text-neutral-400">this sprite</span>}</span>
        <span className="flex shrink-0 items-center gap-0.5">
          {kind === "var" && (
            <button
              onClick={() => onMonitor(n, scope)} aria-pressed={shown}
              title={shown ? "Hide this variable on the stage" : "Show this variable on the stage"}
              aria-label={shown ? `Hide ${n} on the stage` : `Show ${n} on the stage`}
              className={`rounded p-1 ${shown ? "text-orange-600" : "text-neutral-300 hover:text-neutral-600"}`}
            ><Icon name="eye" className="h-4 w-4" /></button>
          )}
          <button className="rounded p-0.5 text-neutral-400 hover:text-red-600" title="Delete" onClick={() => onRemove(kind, n, scope)}><Icon name="close" className="h-3.5 w-3.5" /></button>
        </span>
      </div>
    )
  }
  return (
    <section className="mb-4">
      <h3 className="mb-1 text-sm font-semibold">{title}</h3>
      {g.map(n => row(n, "global"))}
      {l.map(n => row(n, "local"))}
      {!g.length && !l.length && <div className="text-xs text-neutral-400">none yet</div>}
      <input
        value={name} onChange={e => { setName(e.target.value); setErr("") }}
        onKeyDown={e => e.key === "Enter" && add(isStage ? "global" : "local")}
        placeholder={`new ${kind} name`} className="mt-1 w-full rounded border px-2 py-1 text-sm"
      />
      <div className="mt-1 flex gap-1">
        <button className={btn} onClick={() => add("global")}>+ for all sprites</button>
        {!isStage && <button className={btn} onClick={() => add("local")}>+ for this sprite</button>}
      </div>
      {err && <div className="mt-1 text-xs text-red-600">{err}</div>}
    </section>
  )
}

export default function DataPanel(p: Props) {
  const [header, setHeader] = useState("")
  const [err, setErr] = useState("")
  const newBlock = () => {
    if (!parseHeader(header.trim())) return setErr("Start with a word, e.g.  wiggle (steps)")
    p.onNewBlock(header.trim())
    setHeader(""); setErr("")
  }
  const show = (c: CustomDef) => c.parts.map(x => ("w" in x ? x.w : `(${x.p})`)).join(" ")
  return (
    <div className="p-3">
      <NameList title="Variable names" kind="var" g={p.globalVars} l={p.localVars} isStage={p.isStage}
        taken={[...p.globalVars, ...p.localVars]} onAdd={p.onAdd} onRemove={p.onRemove}
        monitored={p.monitored} onMonitor={p.onMonitor} />
      <NameList title="List names" kind="list" g={p.globalLists} l={p.localLists} isStage={p.isStage}
        taken={[...p.globalLists, ...p.localLists]} onAdd={p.onAdd} onRemove={p.onRemove}
        monitored={p.monitored} onMonitor={p.onMonitor} />
      <section>
        <h3 className="mb-1 text-sm font-semibold">Custom blocks</h3>
        {p.custom.map(c => (
          <div key={c.proccode} className="px-1 py-0.5 text-sm">
            <ToshSnippet text={show(c)} scope={{ vars: [], lists: [], custom: [c] }} />
          </div>
        ))}
        {!p.custom.length && <div className="text-xs text-neutral-400">none in this sprite</div>}
        <input
          value={header} onChange={e => { setHeader(e.target.value); setErr("") }}
          onKeyDown={e => e.key === "Enter" && newBlock()}
          placeholder="wiggle (steps)" className="mt-1 w-full rounded border px-2 py-1 text-sm"
        />
        <button className={`${btn} mt-1`} onClick={newBlock}>+ define block</button>
        {err && <div className="mt-1 text-xs text-red-600">{err}</div>}
        <p className="mt-2 text-xs text-neutral-500">Blocks are per sprite. Call one by typing its words, e.g. <code>wiggle 10</code>. Use a parameter as <code>(steps)</code>.</p>
      </section>
    </div>
  )
}
