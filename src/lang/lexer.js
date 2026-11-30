// Moo lexer for Tosh3. Ported from the lexer embedded in Tosh2's grammar.ne:
//  - '{' and '}' tokens REMOVED (blocks are closed with `end`)
// ES module (Vite can't load CJS from src/).
//  - `end` / `else` stay ordinary words; nearley matches them as literals
//    ("end", "else") against token text, so the grammar needs no extra token.
import moo from 'moo'

export default moo.compile([
  { type: 'NL',      match: '\n', lineBreaks: true },
  { type: 'WS',      match: /[ \t]+/ },
  { type: 'ellips',  match: /\.{3}/ },
  { type: 'comment', match: /\/{2}(?:.*)$/, value: x => x.slice(2) },
  { type: 'false',   match: '<>' },
  { type: 'zero',    match: '()' },
  { type: 'empty',   match: '_' },
  { type: 'number',  match: /[0-9]+(?:\.[0-9]+)?e-?[0-9]+/ },
  { type: 'number',  match: /(?:0|[1-9][0-9]*)?\.[0-9]+/ },
  { type: 'number',  match: /(?:0|[1-9][0-9]*)\.[0-9]*/ },
  { type: 'number',  match: /0|[1-9][0-9]*/ },
  { type: 'color',   match: /#[A-Fa-f0-9]{3}(?:[A-Fa-f0-9]{3})?/, value: x => x.slice(1) },
  { type: 'string',  match: /"(?:(?:\\["\\]|[^\n"\\])*)"/, value: x => x.slice(1, -1) },
  { type: 'string',  match: /'(?:(?:\\['\\]|[^\n'\\])*)'/, value: x => x.slice(1, -1) },
  { type: 'lparen',  match: '(' },
  { type: 'rparen',  match: ')' },
  { type: 'langle',  match: '<' },
  { type: 'rangle',  match: '>' },
  { type: 'lsquare', match: '[' },
  { type: 'rsquare', match: ']' },
  { type: 'cloud',   match: /[☁]/ },
  { type: 'input',   match: /%[a-z](?:\.[a-zA-Z]+)?/ },
  { type: 'symbol',  match: /[-%#+*/=^,?]/ },
  { type: 'symbol',  match: /[_A-Za-z][-_A-Za-z0-9:',.]*/ },
  { type: 'iden',    match: /[^\n \t"'()<>=*\/+-]+/ },
  { type: 'ERROR',   error: true },
])
