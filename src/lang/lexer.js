/**
 * Tokenizer for the Tosh3 language.
 *
 * Together with the rules in `tosh.ne` this file is the lexical half of the
 * language definition: what a "word", a number, a literal or a block input
 * looks like in Tosh3 source.
 *
 * moo compiles the rules into one regex and takes the first rule that matches at
 * the current position, so the order below is part of the definition. The two
 * places where it matters are marked: a specific form has to come before the
 * general rule that would otherwise eat its first character (a comment before
 * `/`, a colour before `#`, an empty paren pair before `(`, `<>` before `<`,
 * `%n` before `%`, `...` before an identifier).
 *
 * Token `type` names are referenced by the grammar (`%NL`, `%number`, `%string`,
 * `%symbol`, `%iden`, `%input`, ...) and must stay as they are.
 */
import moo from 'moo'

// ---- Numbers ---------------------------------------------------------------

/** Exponent form, e.g. `3e-5` or `1.5e3` (Scratch writes small numbers this way). */
const EXPONENT = /[0-9]+(?:\.[0-9]+)?e-?[0-9]+/
/** Fraction with an optional integer part, e.g. `.5` or `12.25`. */
const FRACTION = /(?:0|[1-9][0-9]*)?\.[0-9]+/
/** Fraction with a trailing point, e.g. `12.`. */
const TRAILING_POINT = /(?:0|[1-9][0-9]*)\.[0-9]*/
/** Plain integer. No leading zeroes, so `01` stays an identifier. */
const INTEGER = /0|[1-9][0-9]*/

// ---- Literals --------------------------------------------------------------

/** `#rgb` / `#rrggbb`; the parser receives the digits without the `#`. */
const COLOR = /#[A-Fa-f0-9]{3}(?:[A-Fa-f0-9]{3})?/
/** Double-quoted string. Only `\"` and `\\` are escapes; a raw newline ends it. */
const DOUBLE_QUOTED = /"(?:(?:\\["\\]|[^\n"\\])*)"/
/** Single-quoted string, same escaping rules. */
const SINGLE_QUOTED = /'(?:(?:\\['\\]|[^'\n\\])*)'/

// ---- Block syntax ----------------------------------------------------------

/** A Scratch input slot: `%s`, `%n`, `%b`, or an escaped one such as `%a.b`. */
const INPUT = /%[a-z](?:\.[a-zA-Z]+)?/
/** A word starting with a letter or `_`: block names, `end`, `else`, variable names. */
const WORD = /[_A-Za-z][-_A-Za-z0-9:',.]*/
/** A punctuation symbol. Listed one character at a time so each is its own token. */
const SYMBOL_CHAR = /[-%#+*/=^,?]/
/** Fallback for anything else: runs up to whitespace, a quote, a bracket or an operator. */
const IDENTIFIER = /[^\n \t"'()<>=*\/+-]+/

export default moo.compile([
  // Line structure. Newlines are tokens because scripts are line based; spaces
  // and tabs are only separators.
  { type: 'NL',      match: '\n', lineBreaks: true },
  { type: 'WS',      match: /[ \t]+/ },

  // `...` before anything else that could absorb the dots (identifiers may
  // contain `.`).
  { type: 'ellips',  match: /\.{3}/ },

  // `//` before the `/` symbol, otherwise every comment would lex as an operator.
  { type: 'comment', match: /\/{2}(?:.*)$/, value: x => x.slice(2) },

  // Empty-value forms, each before the bracket or word rule that matches its
  // first character.
  { type: 'false',   match: '<>' },
  { type: 'zero',    match: '()' },
  // Only a lone `_` is the empty value: an identifier may start with `_`
  // (`_Level`, `_ScrX`), and moo takes the first rule that matches, so a bare
  // '_' rule would split those names into `_` + the rest.
  { type: 'empty',   match: /_(?![_A-Za-z0-9])/ },

  // Most specific numeric form first (see the constants above).
  { type: 'number',  match: EXPONENT },
  { type: 'number',  match: FRACTION },
  { type: 'number',  match: TRAILING_POINT },
  { type: 'number',  match: INTEGER },

  // `#` is also a symbol, so the colour rule goes first.
  { type: 'color',   match: COLOR, value: x => x.slice(1) },
  { type: 'string',  match: DOUBLE_QUOTED, value: x => x.slice(1, -1) },
  { type: 'string',  match: SINGLE_QUOTED, value: x => x.slice(1, -1) },

  // Brackets. `()` is matched above, so an empty pair is one `zero` token.
  { type: 'lparen',  match: '(' },
  { type: 'rparen',  match: ')' },
  { type: 'langle',  match: '<' },
  { type: 'rangle',  match: '>' },
  { type: 'lsquare', match: '[' },
  { type: 'rsquare', match: ']' },

  // Cloud variables are marked with a cloud glyph.
  { type: 'cloud',   match: /[☁]/ },

  // `%` also starts a symbol, so an input slot has to win first.
  { type: 'input',   match: INPUT },

  // Operators, then words, then the catch-all identifier.
  { type: 'symbol',  match: SYMBOL_CHAR },
  { type: 'symbol',  match: WORD },
  { type: 'iden',    match: IDENTIFIER },

  // Anything moo cannot match is reported to the parser as an error token.
  { type: 'ERROR',   error: true },
])
