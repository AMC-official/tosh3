import type { ReactNode } from "react"
import { highlightLine, type HighlightScope } from "../editor/highlight"

const EMPTY: HighlightScope = { vars: [], lists: [], custom: [] }

/** A read-only Tosh snippet coloured with the editor's grammar-driven syntax classes. */
export default function ToshSnippet({ text, scope = EMPTY, className = "" }: {
  text: string
  scope?: HighlightScope
  className?: string
}) {
  const lines = text.replace(/[ \t]+$/, "").split("\n")
  return (
    <code className={`whitespace-pre font-mono ${className}`}>
      {lines.map((line, li) => {
        const nodes: ReactNode[] = []
        let at = 0
        for (const s of highlightLine(line, scope)) {
          if (s.from > at) nodes.push(line.slice(at, s.from))
          nodes.push(<span key={`${li}-${s.from}`} className={s.cls}>{line.slice(s.from, s.to)}</span>)
          at = s.to
        }
        nodes.push(line.slice(at))
        return <span key={li}>{nodes}{li < lines.length - 1 ? "\n" : null}</span>
      })}
    </code>
  )
}
