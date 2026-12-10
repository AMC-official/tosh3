import { useEffect, useMemo, useState, type ReactNode } from "react"
import { patterns } from "../lang/grammar-info"
import type { HighlightScope } from "../editor/highlight"
import { BLOCK_HELP, CATEGORY_NOTE, CUSTOM_HELP, EXPRESSION_HELP } from "./block-help"
import { Icon } from "./Icons"
import ToshSnippet from "./ToshSnippet"

type Tab = "about" | "guide" | "blocks"

const CATEGORIES: [string, string][] = [
  ["events", "Events"],
  ["motion", "Motion"],
  ["looks", "Looks"],
  ["sound", "Sound"],
  ["control", "Control"],
  ["sensing", "Sensing"],
  ["operators", "Operators"],
  ["variable", "Variables"],
  ["list", "Lists"],
  ["pen", "Pen"],
  ["custom", "Custom blocks"],
]

interface Row { syntax: string; desc: string }
interface Group { id: string; label: string; rows: Row[] }
const pretty = (tpl: string) => tpl.replace(/@var/g, "myVar").replace(/@list/g, "myList")

/** The grammar's real patterns, grouped by block category (deduplicated, descriptions attached). */
const BLOCKS: Group[] = (() => {
  const byCat = new Map<string, Row[]>()
  const seen = new Set<string>()
  for (const p of patterns) {
    const key = p.cat + "|" + p.tpl
    if (seen.has(key)) continue
    seen.add(key)
    const rows = byCat.get(p.cat) ?? []
    rows.push({ syntax: pretty(p.tpl), desc: BLOCK_HELP[p.tpl] ?? "" })
    byCat.set(p.cat, rows)
  }
  const ops = byCat.get("operators") ?? []
  for (const x of EXPRESSION_HELP) ops.push(x)
  byCat.set("operators", ops)
  byCat.set("custom", [...(byCat.get("custom") ?? []), ...CUSTOM_HELP])
  return CATEGORIES
    .map(([id, label]) => ({ id, label, rows: byCat.get(id) ?? [] }))
    .filter(g => g.rows.length > 0)
})()

/** Names used in the guide's examples, so every snippet is coloured exactly like the editor. */
const GUIDE_SCOPE: HighlightScope = {
  vars: ["score", "lives", "name", "speed", "height", "times", "myVar"],
  lists: ["highscores", "myList"],
  custom: [{ parts: [{ w: "jump" }, { p: "height" }, { p: "times" }], proccode: "jump %s %s" }],
}

function Code({ children }: { children: string }) {
  return (
    <pre className="mt-2 overflow-x-auto rounded-lg border border-neutral-200 bg-neutral-100 p-3 text-xs leading-relaxed">
      <ToshSnippet text={children} scope={GUIDE_SCOPE} />
    </pre>
  )
}

function Sec({ n, title, children }: { n: string; title: string; children: ReactNode }) {
  return (
    <section className="border-t border-neutral-200 pt-4 first:border-t-0 first:pt-0">
      <h3 className="mb-1 text-sm font-semibold"><span className="mr-1.5 text-neutral-400">{n}</span>{title}</h3>
      <div className="space-y-2">{children}</div>
    </section>
  )
}

function K({ children }: { children: ReactNode }) {
  return <code className="rounded bg-neutral-100 px-1 font-mono text-[0.85em]">{children}</code>
}

function Bullets({ items }: { items: ReactNode[] }) {
  return <ul className="list-disc space-y-1 pl-5">{items.map((it, i) => <li key={i}>{it}</li>)}</ul>
}

const tabBtn = "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors"

export default function HelpDialog({ onClose }: { onClose(): void }) {
  const [tab, setTab] = useState<Tab>("about")
  const [q, setQ] = useState("")

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", k)
    return () => window.removeEventListener("keydown", k)
  }, [onClose])

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (!needle) return BLOCKS
    return BLOCKS
      .map(g => ({ ...g, rows: g.rows.filter(r => `${r.syntax} ${r.desc}`.toLowerCase().includes(needle)) }))
      .filter(g => g.rows.length > 0)
  }, [q])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-modal="true" aria-labelledby="help-title" className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-neutral-200 bg-surface shadow-2xl">
        <div className="flex items-center gap-3 border-b border-neutral-200 px-4 py-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-100 text-violet-700"><Icon name="help" className="h-5 w-5" /></div>
          <div className="min-w-0">
            <h2 id="help-title" className="text-base font-semibold">Tosh3 — Help &amp; About</h2>
            <p className="truncate text-xs text-neutral-500">Text-to-Scratch 3.0 IDE</p>
          </div>
          <button onClick={onClose} title="Close" aria-label="Close help" className="ml-auto rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800">
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>

        <div className="flex gap-1 border-b border-neutral-200 px-3 py-2">
          {([["about", "About"], ["guide", "Syntax guide"], ["blocks", "Blocks"]] as [Tab, string][]).map(([id, label]) => (
            <button
              key={id} onClick={() => setTab(id)}
              className={`${tabBtn} ${tab === id ? "bg-violet-100 text-violet-700" : "text-neutral-600 hover:bg-neutral-100"}`}
            >{label}</button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-auto p-4 text-sm leading-relaxed">
          {tab === "about" && (
            <div className="space-y-4">
              <section>
                <h3 className="mb-1 text-sm font-semibold">What this is</h3>
                <p>Tosh3 is a text-based editor for Scratch 3.0 projects. You type the scripts of each sprite, the editor compiles them to a real <code className="rounded bg-neutral-100 px-1">.sb3</code> project, and the official Scratch VM runs it on the stage on the right.</p>
              </section>
              <section>
                <h3 className="mb-1 text-sm font-semibold">Getting started</h3>
                <ul className="list-disc space-y-1 pl-5">
                  <li><b>Pick a sprite</b> — click one in the strip under the stage; the Code tab shows its scripts, and <b>Code / Sprite editor / Sounds</b> switch what you are editing. The left panel holds its variables, lists and custom blocks, or the ones shared by every sprite.</li>
                  <li><b>Type the scripts</b> — one block per line, a hat first, <code className="rounded bg-neutral-100 px-1">end</code> for every loop or <code className="rounded bg-neutral-100 px-1">if</code>. The <b>Syntax guide</b> tab documents the whole language.</li>
                  <li><b>Run it</b> — the green flag compiles and starts the project, pause stops stepping, stop clears every thread. The line under the stage says loading, ready, running or paused.</li>
                  <li><b>Sprite properties</b> — name, x/y, show/hide, size and direction update the live stage as you change them; the 180° button flips the heading and Mirror switches to the left-right rotation style.</li>
                  <li><b>Console</b> — engine events, say/think output and errors, filterable by engine / output / issues, with search, copy and auto-scroll.</li>
                  <li><b>Save and open</b> — <b>Save .sb3</b> downloads the project; <b>Open</b> loads <code className="rounded bg-neutral-100 px-1">.sb3</code> and converts <code className="rounded bg-neutral-100 px-1">.sb2</code>/<code className="rounded bg-neutral-100 px-1">.sb</code> through the VM. The moon/sun button switches the theme.</li>
                  <li><b>On a phone</b> — the bottom bar switches Code / Stage / Variables, and the stage sheet has fullscreen, on-screen keys and a joystick for testing games.</li>
                </ul>
              </section>
              <section>
                <h3 className="mb-1 text-sm font-semibold">How it works</h3>
                <ul className="list-disc space-y-1 pl-5">
                  <li>The code is parsed by a Nearley grammar with a Moo lexer, so errors are reported as data, never as a crash.</li>
                  <li>Each sprite's scripts become Scratch blocks; costumes and sounds are packed into the project's assets.</li>
                  <li>The stage is a sandboxed iframe running <code className="rounded bg-neutral-100 px-1">scratch-vm</code> + <code className="rounded bg-neutral-100 px-1">scratch-render</code> from the official packages.</li>
                  <li>Everything happens in your browser. Nothing is uploaded, and it keeps working offline after the first load.</li>
                </ul>
              </section>
              <section>
                <h3 className="mb-1 text-sm font-semibold">Version</h3>
                <p className="text-neutral-600">Tosh3 0.9.0b-r2 alpha — Scratch 3.0 only. Projects you save open on scratch.mit.edu (File → Load from your computer).</p>
              </section>
            </div>
          )}

          {tab === "guide" && (
            <div className="space-y-4">
              <p className="text-neutral-600">
                The complete syntax of the language, from a single line to custom blocks. Every snippet below is
                compiled by the same grammar the editor uses — the <b>Blocks</b> tab lists every word it accepts.
              </p>

              <Sec n="1" title="One line, one block">
                <p>
                  You write Scratch blocks as lines of words, one block per line, in the order they should run.
                  Each sprite (and the stage) has its own code; the sprite you select in the strip under the stage
                  is the one you are editing.
                </p>
                <Bullets items={[
                  <>A block is a fixed sequence of words, plus its inputs. Nothing else may appear on the line — no
                    semicolons, no extra words, no wrapping braces.</>,
                  <>Indentation is cosmetic: <K>Enter</K> indents the next line, and <K>end</K>/<K>else</K> snap back
                    when you finish typing them, but the compiler never needs it.</>,
                  <>Separate scripts with a blank line. A script is one hat plus every line under it; blank lines
                    inside a loop or an <K>if</K> are ignored.</>,
                  <><K>//</K> starts a comment that runs to the end of the line. It can follow code or sit on its own
                    line, and it is stripped before parsing — so <K>//</K> inside quotes stays text. <K>#</K> is not a
                    comment: it starts a colour.</>,
                  <>Keywords are lowercase (<K>when</K>, <K>repeat</K>, <K>end</K>). Names — variables, lists, custom
                    blocks, sprite names in quotes — keep the exact spelling and case you gave them.</>,
                  <>The red status bar above the bottom bar shows the first error, and the line it is on is highlighted;
                    hover the marker to read the message again.</>,
                ]} />
                <Code>{`// a script: hat first, then its blocks
when flag clicked
  set score to 0 // start from zero
  say 'Ready!'`}</Code>
              </Sec>

              <Sec n="2" title="Hats — what starts a script">
                <p>Every script begins with exactly one hat. A stack that starts with an ordinary block is valid
                  code but nothing ever starts it, so give each script a hat.</p>
                <Bullets items={[
                  <><K>when flag clicked</K> — also written <K>when green flag clicked</K>.</>,
                  <><K>when space key pressed</K> — any single character or key name (see section 11).</>,
                  <><K>when this sprite clicked</K></>,
                  <><K>when backdrop switches to 'night'</K> — the backdrop name is always quoted.</>,
                  <><K>when loudness &gt; 10</K> — sensors: <K>loudness</K>, <K>timer</K>, <K>video motion</K>, then a
                    threshold number.</>,
                  <><K>when I receive 'start'</K> — the broadcast name is always quoted.</>,
                  <><K>when I start as a clone</K> — runs inside each clone the moment it is created.</>,
                ]} />
                <Code>{`when this sprite clicked
  say 'clicked'

when backdrop switches to 'night'
  say 'night'

when loudness > 10
  say 'loud'`}</Code>
                <p className="text-xs text-neutral-500">A custom block's body is the one script that begins with
                  <K>define</K> instead of a hat.</p>
              </Sec>

              <Sec n="3" title="Values — numbers, text, colours, true/false">
                <Bullets items={[
                  <><b>Numbers</b> are written plainly: <K>10</K>, <K>3.5</K>, <K>.5</K>, <K>1e-3</K>, <K>-4</K>.
                    No thousands separators, no hex numbers outside colour slots.</>,
                  <><b>Text</b> is quoted with single or double quotes: <K>'hello'</K>, <K>"hello"</K>. Use
                    <K>\'</K> / <K>\"</K> for a quote inside the same kind of quotes, and <K>\\</K> for a backslash.
                    Text cannot span lines.</>,
                  <><b>Colours</b> are a name or a hex code in colour slots: <K>red</K>, <K>orange</K>, <K>yellow</K>,
                    <K>green</K>, <K>blue</K>, <K>purple</K>, <K>black</K>, <K>white</K>, <K>pink</K>, <K>brown</K>,
                    <K>#f80</K>, <K>#ff8800</K>.</>,
                  <><b>True/false</b>: a condition is a comparison, a predicate, or an <K>and</K>/<K>or</K>/<K>not</K>
                    combination of them. <K>&lt;&gt;</K> on its own is an empty (false) condition.</>,
                  <><b>Empty input</b>: <K>_</K> leaves a slot blank — <K>say _</K> clears the bubble,
                    <K>wait _ secs</K> waits nothing, <K>(join _ 'x')</K> is just <K>'x'</K>.</>,
                  <><b>Numbers and text are interchangeable</b> in most slots (<K>say 5</K> and <K>say '5'</K> both
                    work), but a slot that names something — costume, backdrop, sound, sprite, broadcast — always
                    wants a quoted name, even a number: <K>switch costume to '2'</K>.</>,
                ]} />
                <Code>{`say 5
say '5'
say "double quotes work"
say 'it\\'s escaped'
set pen color to #4f8
set pen color to red
say _`}</Code>
              </Sec>

              <Sec n="4" title="Filling in a block's inputs">
                <p>
                  Between the words of a block are slots — number, text, colour, menu word, condition, or a name.
                  Put a value there, and wrap any calculation in parentheses so the parser knows where it ends.
                </p>
                <Bullets items={[
                  <>Parentheses group and compute: <K>move (10 * 2) steps</K>, <K>go to x: (x position + 5) y: 0</K>.</>,
                  <>Reporters can be used bare or in parentheses: both <K>move x position steps</K> and
                    <K>move (x position) steps</K> work.</>,
                  <>Menu words must match the block exactly: <K>turn right 15 degrees</K> (or <K>turn cw 15 degrees</K>),
                    <K>set rotation style left-right</K>, <K>set ghost effect to 40</K>.</>,
                  <>Mind the punctuation that belongs to the block: <K>x:</K> and <K>y:</K>, a trailing <K>%</K> after
                    size/volume/transparency, <K>bpm</K> after tempo, <K>secs</K> after a duration, <K>beats</K> after a
                    note, and the comma in <K>if on edge, bounce</K>.</>,
                  <>Question blocks end in <K>?</K>: <K>touching edge?</K>, <K>mouse down?</K>,
                    <K>key space pressed?</K>.</>,
                ]} />
                <Code>{`move (10 * 2) steps
go to x: (x position + 5) y: 0
set size to 50 %
say (join 'Score: ' (score))
set ghost effect to 40`}</Code>
              </Sec>

              <Sec n="5" title="Expressions and maths">
                <p>Arithmetic is ordinary infix maths, with the usual precedence:</p>
                <Bullets items={[
                  <><K>+</K> and <K>-</K> bind loosest, then <K>*</K>, <K>/</K> and <K>mod</K>. Parentheses beat both.</>,
                  <>Unary and functions sit tightest: <K>round</K>, <K>abs of</K>, <K>floor of</K>, <K>ceiling of</K>,
                    <K>sqrt of</K>, <K>sin of</K>, <K>cos of</K>, <K>tan of</K>, <K>asin of</K>, <K>acos of</K>,
                    <K>atan of</K>, <K>ln of</K>, <K>log of</K>, <K>e ^ of</K> and <K>10 ^ of</K>.</>,
                  <><K>pick random 1 to 6</K> is a value; <K>length of 'text'</K> and <K>letter 3 of 'text'</K> read
                    text; <K>length of myList</K> counts list items; <K>distance to mouse-pointer</K> and
                    <K>costume # of 'Sprite2'</K> read another sprite.</>,
                  <>A minus sign only applies to a number. To negate a variable write <K>-1 * speed</K> or
                    <K>(0 - speed)</K>; <K>-speed</K> is a syntax error.</>,
                  <><K>join</K> takes exactly two values, and each must be text, a number or a parenthesised
                    expression: <K>(join 'Score: ' (score))</K>.</>,
                ]} />
                <Code>{`say (1 + 2 * 3)
set speed to (round (score / 3) + 1)
say (abs of -3)
say (pick random 1 to 6)
say (letter 2 of 'Tosh')
say (distance to mouse-pointer)
say (10 ^ of 2)`}</Code>
                <p className="text-xs text-neutral-500">
                  Bare reporters need no parentheses when they are the whole input: <K>say x position</K>,
                  <K>wait timer secs</K>.
                </p>
              </Sec>

              <Sec n="6" title="Conditions">
                <Bullets items={[
                  <>Comparisons: <K>&gt;</K>, <K>&lt;</K>, <K>=</K>. <K>=</K> compares text as well as numbers
                    (<K>(name) = 'Bob'</K>). <K>&lt;&gt;</K> alone means false.</>,
                  <>Predicates are conditions by themselves: <K>touching edge?</K>, <K>touching 'Sprite2'?</K>,
                    <K>touching color #ff0000?</K>, <K>key space pressed?</K>, <K>mouse down?</K>,
                    <K>highscores contains 'Bob'?</K>.</>,
                  <><K>and</K> / <K>or</K> combine conditions (left to right, after the comparisons); <K>not</K>
                    negates the condition that follows it.</>,
                  <><K>contains</K> checks text: <K>'hello' contains 'a'?</K> is true when the first text includes the
                    second, ignoring case.</>,
                  <>Angle brackets are optional grouping: <K>if score &gt; 5 then</K> and
                    <K>if &lt;score &gt; 5&gt; then</K> are the same. Parentheses are <i>not</i> — they group values,
                    so <K>if (score &gt; 5) then</K> is an error.</>,
                  <>A bare variable is not a condition: <K>if score then</K> fails. Compare it:
                    <K>if score &gt; 0 then</K>.</>,
                ]} />
                <Code>{`if score > 5 and lives > 0 then
  say 'still in the game'
end
if (name) = 'Bob' or <key space pressed?> then
  say 'hello Bob'
end
if not mouse down? then
  say 'click me'
end`}</Code>
              </Sec>

              <Sec n="7" title="Loops and branches (C-blocks)">
                <p>
                  <K>repeat</K>, <K>forever</K>, <K>repeat until</K>, <K>if</K> and <K>define</K> open a block: the
                  lines under them are the body, and a bare <K>end</K> closes the innermost open block.
                </p>
                <Bullets items={[
                  <><K>repeat 10</K> — a count, no “times”.</>,
                  <><K>forever</K> — runs until the project stops.</>,
                  <><K>repeat until score &gt; 5</K> — repeats while the condition is <i>false</i>.</>,
                  <><K>if score &gt; 5 then</K> … <K>end</K>; add <K>else</K> on its own line for the other branch.</>,
                  <><K>wait until mouse down?</K> is an ordinary block: condition first, no <K>end</K>.</>,
                  <>Bodies nest freely; <K>else</K> belongs to the closest open <K>if</K>.</>,
                ]} />
                <Code>{`forever
  if key right arrow pressed? then
    change x by 4
  end
end

repeat 3
  stamp
  move 60 steps
  turn right 120 degrees
end

if score > 10 then
  say 'High score!' for 2 secs
else
  change score by 1
end`}</Code>
              </Sec>

              <Sec n="8" title="Variables">
                <p>
                  Declare variables in the left panel — <b>for all sprites</b> (global) or <b>this sprite</b> (local).
                  The name must be letters, digits and <K>_</K>, cannot start with a digit, and is unique; it is also
                  case-sensitive. A sprite can only use names that are declared for it.
                </p>
                <Bullets items={[
                  <>Write the name bare — no quotes, no sigil: <K>set score to 0</K>.</>,
                  <><K>change score by 1</K> adds; <K>set score to 'text'</K> stores text.</>,
                  <><K>show variable score</K> / <K>hide variable score</K> toggle the stage monitor.</>,
                  <><K>say (score)</K> or <K>say score</K> reads it; it can appear anywhere a value fits.</>,
                  <>A typo like <K>set scores to 0</K> is a syntax error, not a new variable.</>,
                ]} />
                <Code>{`set score to 0
change score by 1
show variable score
say (score)`}</Code>
              </Sec>

              <Sec n="9" title="Lists">
                <p>Lists are declared the same way and used with the same bare names. Items are numbered from 1;
                  <K>last</K> and <K>random</K> are accepted wherever a position is.</p>
                <Bullets items={[
                  <><K>add 'x' to highscores</K> — append.</>,
                  <><K>insert 'x' at 1 of highscores</K> — insert before position 1.</>,
                  <><K>replace item 2 of highscores with score</K>.</>,
                  <><K>delete 2 of highscores</K>, <K>delete last of highscores</K>, <K>delete all of highscores</K>.</>,
                  <><K>item 1 of highscores</K>, <K>item last of highscores</K>, <K>length of highscores</K>.</>,
                  <><K>show list highscores</K> / <K>hide list highscores</K>.</>,
                ]} />
                <Code>{`add score to highscores
insert 0 at 1 of highscores
replace item 2 of highscores with score
delete last of highscores
say (item 1 of highscores)
say (length of highscores)`}</Code>
              </Sec>

              <Sec n="10" title="Custom blocks">
                <p>
                  A definition starts with <K>define</K>, then the block's words, with each parameter in parentheses.
                  The body follows and closes with <K>end</K>. Parameters are single words, and inside the body they
                  behave like variables. Custom blocks belong to one sprite.
                </p>
                <Bullets items={[
                  <>Call it by typing its words in order, with a value for each parameter:
                    <K>jump 20 3</K> for <K>(height) (times)</K>.</>,
                  <>Arguments are values, so quoted text works: <K>jump 'high' 2</K>; <K>_</K> passes an empty.</>,
                  <>Order does not matter — a call can appear above the definition in the same sprite.</>,
                  <>Too few or too many arguments is a syntax error, as is calling a block defined in another
                    sprite.</>,
                  <>Calls are statements only: they have no return value, so they cannot fill a value slot.</>,
                ]} />
                <Code>{`define jump (height) (times)
  repeat times
    change y by height
    wait 0.1 secs
    change y by (0 - height)
  end
end

when flag clicked
  jump 20 3`}</Code>
              </Sec>

              <Sec n="11" title="Messages, clones and keys">
                <Bullets items={[
                  <><K>broadcast 'start'</K> sends a message; <K>broadcast 'start' and wait</K> waits for every
                    receiver to finish. Names are quoted, and may contain spaces.</>,
                  <><K>when I receive 'start'</K> is the matching hat.</>,
                  <><K>create clone of myself</K> or <K>create clone of 'Sprite2'</K>; a clone runs
                    <K>when I start as a clone</K>, and <K>delete this clone</K> removes it.</>,
                  <>Keys: write the character itself (<K>when a key pressed</K>, <K>when ; key pressed</K>) or a key
                    name: <K>semicolon</K>, <K>colon</K>, <K>comma</K>, <K>period</K>, <K>slash</K>,
                    <K>backslash</K>, <K>question</K>, <K>exclamation</K>, <K>dash</K>, <K>equals</K>,
                    <K>plus</K>, <K>star</K>, <K>percent</K>, <K>dollar</K>, <K>hash</K>, <K>at</K>,
                    <K>ampersand</K>, <K>pipe</K>, <K>tilde</K>, <K>caret</K>, <K>underscore</K>,
                    <K>apostrophe</K>.</>,
                  <>Special keys: <K>space</K>, <K>enter</K>, <K>up arrow</K>, <K>down arrow</K>,
                    <K>left arrow</K>, <K>right arrow</K>, and <K>any</K> — <K>when any key pressed</K>,
                    <K>key any pressed?</K>.</>,
                ]} />
                <Code>{`broadcast 'start level' and wait

when I receive 'start level'
  create clone of myself

when I start as a clone
  show
  wait 1 secs
  delete this clone

when semicolon key pressed
  say 'semicolon'
when any key pressed
  say 'any'`}</Code>
              </Sec>

              <Sec n="12" title="Extensions: Translate, Text to Speech, Makey Makey and micro:bit">
                <p>
                  These blocks use Scratch extensions. Tosh adds the extension to the saved project automatically, so
                  they open and run in Scratch too. Menu values are quoted text, like other name slots.
                </p>
                <Bullets items={[
                  <><b>Translate</b> — <K>translate 'hello' to 'es'</K> returns the translated text; the language is a
                    code such as <K>'es'</K>, <K>'fr'</K> or <K>'ja'</K>. <K>language</K> reports the viewer's code.</>,
                  <><b>Text to speech</b> — <K>speak 'hello'</K> talks and waits; <K>set voice to 'alto'</K> and
                    <K>set speech language to 'en'</K> choose the voice and language.</>,
                  <><b>Makey Makey</b> — <K>when makey key 'space' pressed</K> is a hat; <K>when makey sequence 'space up'
                    pressed</K> fires after those keys in order.</>,
                  <><b>micro:bit hats</b> — <K>when micro bit button 'A' pressed</K>, <K>when micro bit gesture 'moved'</K>,
                    <K>when micro bit tilted 'any'</K>, <K>when micro bit pin '0' connected</K>.</>,
                  <><b>micro:bit conditions</b> — <K>micro bit button 'A' pressed?</K>, <K>micro bit tilted 'front'?</K>,
                    and the reporter <K>micro bit tilt angle 'front'</K>.</>,
                  <><b>micro:bit display</b> — <K>display micro bit symbol '01010...'</K> (25 zeros and ones),
                    <K>display micro bit text 'Hi'</K>, <K>clear micro bit display</K>.</>,
                ]} />
                <Code>{`when flag clicked
  say (translate 'hello' to 'es')
  speak 'hello'

when makey key 'space' pressed
  say 'jump'

when micro bit button 'A' pressed
  if micro bit tilted 'front'? then
    display micro bit text 'Front'
  else
    clear micro bit display
  end`}</Code>
              </Sec>

              <Sec n="13" title="Common errors and how to fix them">
                <Bullets items={[
                  <><b>“unexpected &quot;word&quot;”</b> — that word is not part of the block you are writing.
                    Check the word order, that a keyword is lowercase, that a variable was declared, and that the
                    words match the template in the <b>Blocks</b> tab.</>,
                  <><b>“unexpected &quot;hello&quot;”</b> after <K>say</K> — text needs quotes: <K>say 'hello'</K>.</>,
                  <><b>“Incomplete script: a block is missing its end”</b> — a <K>repeat</K>, <K>forever</K>,
                    <K>if</K> or <K>define</K> was never closed, or the last line stops mid-block.</>,
                  <><b>“unexpected &quot;then&quot;”</b> in <K>if score then</K> — a bare variable is not a condition;
                    compare it: <K>if score &gt; 0 then</K>.</>,
                  <><b>“unexpected &quot;2&quot;”</b> in <K>switch costume to 2</K> — name slots take quoted names:
                    <K>switch costume to '2'</K>.</>,
                  <><b>“unexpected &quot;times&quot;”</b> in <K>repeat 10 times</K> — the block has no “times”:
                    <K>repeat 10</K>.</>,
                  <><b>“unexpected &quot;speed&quot;”</b> in <K>change x by -speed</K> — a minus only negates a
                    number: <K>change x by -1 * speed</K> or <K>(0 - speed)</K>.</>,
                  <><b>“unexpected &quot;&gt;&quot;”</b> in <K>if (score &gt; 5) then</K> — parentheses group values,
                    not conditions; use <K>if &lt;score &gt; 5&gt; then</K> or no brackets at all.</>,
                  <><b>“unexpected &quot;=&quot;”</b> in <K>say (score = 5)</K> — a condition is not a value; put it
                    in an <K>if</K> or <K>wait until</K>.</>,
                  <><b>“unexpected &quot;end&quot;”</b> — there is no open block for that <K>end</K>.</>,
                  <><b>“unexpected &quot;When&quot;”</b> — keywords are lowercase: <K>when</K>.</>,
                ]} />
              </Sec>

              <Sec n="14" title="Everything together">
                <p>A complete sprite: a start script, a movement loop, a score with a list, a broadcast and a custom
                  block with parameters.</p>
                <Code>{`when flag clicked
  set score to 0
  set speed to 3
  go to x: -180 y: 0
  broadcast 'start' and wait

when I receive 'start'
  forever
    if key right arrow pressed? then
      change x by speed
    end
    if key left arrow pressed? then
      change x by (0 - speed)
    end
    if touching color #ffd700? then
      jump 10 2
      change score by 1
      say (join 'Score: ' (score)) for 0.5 secs
    end
  end

define jump (height) (times)
  repeat times
    change y by height
    wait 0.05 secs
    change y by (0 - height)
  end
end`}</Code>
                <p className="text-xs text-neutral-500">
                  Remember: one block per line, <K>end</K> for every opened block, hats to start scripts, and the
                  <b> Blocks</b> tab for the exact words of any block.
                </p>
              </Sec>
            </div>
          )}

          {tab === "blocks" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search blocks…" aria-label="Search blocks"
                  className="w-56 rounded-lg border border-neutral-300 bg-surface px-3 py-1.5 text-sm outline-none focus:border-blue-500"
                />
                <span className="text-xs text-neutral-500">{q ? `${groups.reduce((n, g) => n + g.rows.length, 0)} match(es)` : "Every block the grammar accepts, with what it does."}</span>
              </div>
              {groups.length === 0 && <p className="text-neutral-500">Nothing matches “{q}”.</p>}
              {groups.map(g => (
                <section key={g.id}>
                  <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: `var(--tosh-${g.id})` }} />
                    {g.label}
                  </h3>
                  {CATEGORY_NOTE[g.id] && <p className="mb-1 text-xs text-neutral-500">{CATEGORY_NOTE[g.id]}</p>}
                  <div className="overflow-hidden rounded-lg border border-neutral-200">
                    {g.rows.map((r, i) => (
                      <div key={r.syntax + i} className={`flex flex-col gap-0.5 px-3 py-1.5 sm:flex-row sm:items-baseline sm:gap-3 ${i % 2 ? "bg-neutral-50" : ""}`}>
                        <ToshSnippet text={r.syntax} className="shrink-0 text-xs" />
                        <span className="text-xs text-neutral-600">{r.desc}</span>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
              <p className="text-xs text-neutral-500">Anything written as <code className="rounded bg-neutral-100 px-1">10</code>, <code className="rounded bg-neutral-100 px-1">'hello'</code>, <code className="rounded bg-neutral-100 px-1">red</code> or <code className="rounded bg-neutral-100 px-1">&lt;&gt;</code> is a slot for your own value. Blocks in C-shapes take a body and need <code className="rounded bg-neutral-100 px-1">end</code>.</p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-neutral-200 px-4 py-2 text-xs text-neutral-500">
          <span>Dismiss with Escape or a click outside.</span>
          <button onClick={onClose} className="rounded-lg bg-neutral-100 px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-200">Close</button>
        </div>
      </div>
    </div>
  )
}
