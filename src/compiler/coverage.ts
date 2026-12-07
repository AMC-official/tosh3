/**
 * Scratch 3 block coverage.
 *
 * `SCRATCH3_OPCODES` is the reference list of blocks a Scratch 3 project can contain (core plus the
 * extensions Tosh targets). `SUPPORTED_OPCODES` is derived from the compiler tables, so it can never
 * drift from what the compiler actually emits. The test in `test/coverage.test.ts` fails when a
 * reference block is neither supported nor listed in `KNOWN_GAPS`, and when a supported opcode is not
 * in the reference list (a typo or a block that no longer exists).
 */
import { DATA, HATS, OPS } from "./blocks"

export interface OpMeta { opcode: string; category: string }

/** Blocks the compiler emits outside the OPS/DATA/HATS tables. */
const SPECIAL_OPCODES = [
  "procedures_definition",
  "procedures_call",
  "argument_reporter_string_number",
  "argument_reporter_boolean",
  "sensing_keypressed",
  "control_stop",
]

const REFERENCE: [string, string][] = [
  // motion
  ["motion_movesteps", "motion"], ["motion_turnright", "motion"], ["motion_turnleft", "motion"],
  ["motion_goto", "motion"], ["motion_gotoxy", "motion"], ["motion_glideto", "motion"],
  ["motion_glidesecstoxy", "motion"], ["motion_pointindirection", "motion"], ["motion_pointtowards", "motion"],
  ["motion_changexby", "motion"], ["motion_setx", "motion"], ["motion_changeyby", "motion"],
  ["motion_sety", "motion"], ["motion_ifonedgebounce", "motion"], ["motion_setrotationstyle", "motion"],
  ["motion_xposition", "motion"], ["motion_yposition", "motion"], ["motion_direction", "motion"],
  // looks
  ["looks_say", "looks"], ["looks_sayforsecs", "looks"], ["looks_think", "looks"],
  ["looks_thinkforsecs", "looks"], ["looks_show", "looks"], ["looks_hide", "looks"],
  ["looks_switchcostumeto", "looks"], ["looks_nextcostume", "looks"], ["looks_switchbackdropto", "looks"],
  ["looks_switchbackdroptoandwait", "looks"], ["looks_nextbackdrop", "looks"], ["looks_changeeffectby", "looks"],
  ["looks_seteffectto", "looks"], ["looks_cleargraphiceffects", "looks"], ["looks_changesizeby", "looks"],
  ["looks_setsizeto", "looks"], ["looks_gotofrontback", "looks"], ["looks_goforwardbackwardlayers", "looks"],
  ["looks_costumenumbername", "looks"], ["looks_backdropnumbername", "looks"], ["looks_size", "looks"],
  // sound
  ["sound_play", "sound"], ["sound_playuntildone", "sound"], ["sound_stopallsounds", "sound"],
  ["sound_changeeffectby", "sound"], ["sound_seteffectto", "sound"], ["sound_cleareffects", "sound"],
  ["sound_changevolumeby", "sound"], ["sound_setvolumeto", "sound"], ["sound_volume", "sound"],
  // events
  ["event_whenflagclicked", "events"], ["event_whenkeypressed", "events"], ["event_whenthisspriteclicked", "events"],
  ["event_whenstageclicked", "events"], ["event_whenbackdropswitchesto", "events"], ["event_whengreaterthan", "events"],
  ["event_whenbroadcastreceived", "events"], ["event_broadcast", "events"], ["event_broadcastandwait", "events"],
  ["event_whentouchingobject", "events"],
  // control
  ["control_wait", "control"], ["control_repeat", "control"], ["control_forever", "control"],
  ["control_if", "control"], ["control_if_else", "control"], ["control_wait_until", "control"],
  ["control_repeat_until", "control"], ["control_while", "control"], ["control_for_each", "control"],
  ["control_start_as_clone", "control"], ["control_create_clone_of", "control"], ["control_delete_this_clone", "control"],
  ["control_stop", "control"],
  // sensing
  ["sensing_touchingobject", "sensing"], ["sensing_touchingcolor", "sensing"], ["sensing_coloristouchingcolor", "sensing"],
  ["sensing_distanceto", "sensing"], ["sensing_askandwait", "sensing"], ["sensing_answer", "sensing"],
  ["sensing_keypressed", "sensing"], ["sensing_mousedown", "sensing"], ["sensing_mousex", "sensing"],
  ["sensing_mousey", "sensing"], ["sensing_setdragmode", "sensing"], ["sensing_loudness", "sensing"],
  ["sensing_timer", "sensing"], ["sensing_resettimer", "sensing"], ["sensing_of", "sensing"],
  ["sensing_current", "sensing"], ["sensing_dayssince2000", "sensing"], ["sensing_username", "sensing"],
  ["sensing_userid", "sensing"], ["sensing_online", "sensing"],
  // operators
  ["operator_add", "operators"], ["operator_subtract", "operators"], ["operator_multiply", "operators"],
  ["operator_divide", "operators"], ["operator_random", "operators"], ["operator_lt", "operators"],
  ["operator_equals", "operators"], ["operator_gt", "operators"], ["operator_and", "operators"],
  ["operator_or", "operators"], ["operator_not", "operators"], ["operator_join", "operators"],
  ["operator_letter_of", "operators"], ["operator_length", "operators"], ["operator_contains", "operators"],
  ["operator_mod", "operators"], ["operator_round", "operators"], ["operator_mathop", "operators"],
  // data
  ["data_variable", "variables"], ["data_setvariableto", "variables"], ["data_changevariableby", "variables"],
  ["data_showvariable", "variables"], ["data_hidevariable", "variables"], ["data_listcontents", "lists"],
  ["data_addtolist", "lists"], ["data_deleteoflist", "lists"], ["data_insertatlist", "lists"],
  ["data_replaceitemoflist", "lists"], ["data_itemoflist", "lists"], ["data_itemnumoflist", "lists"],
  ["data_lengthoflist", "lists"], ["data_listcontainsitem", "lists"], ["data_showlist", "lists"],
  ["data_hidelist", "lists"],
  // procedures
  ["procedures_definition", "custom"], ["procedures_call", "custom"],
  ["argument_reporter_string_number", "custom"], ["argument_reporter_boolean", "custom"],
  // pen
  ["pen_clear", "pen"], ["pen_stamp", "pen"], ["pen_penDown", "pen"], ["pen_penUp", "pen"],
  ["pen_setPenColorToColor", "pen"], ["pen_changePenColorParamBy", "pen"], ["pen_setPenColorParamTo", "pen"],
  ["pen_changePenSizeBy", "pen"], ["pen_setPenSizeTo", "pen"],
  // music
  ["music_playDrumForBeats", "music"], ["music_restForBeats", "music"], ["music_playNoteForBeats", "music"],
  ["music_setInstrument", "music"], ["music_changeTempo", "music"], ["music_setTempo", "music"],
  ["music_getTempo", "music"],
  // video sensing
  ["videoSensing_videoToggle", "videoSensing"], ["videoSensing_setVideoTransparency", "videoSensing"],
  ["videoSensing_videoOn", "videoSensing"],
  // translate
  ["translate_getTranslate", "translate"], ["translate_getViewerLanguage", "translate"],
  // text to speech
  ["text2speech_speakAndWait", "text2speech"], ["text2speech_setVoice", "text2speech"],
  ["text2speech_setLanguage", "text2speech"],
  // makey makey
  ["makeymakey_whenMakeyKeyPressed", "makeymakey"], ["makeymakey_whenCodePressed", "makeymakey"],
  // micro:bit
  ["microbit_whenButtonPressed", "microbit"], ["microbit_isButtonPressed", "microbit"],
  ["microbit_whenGesture", "microbit"], ["microbit_displaySymbol", "microbit"],
  ["microbit_displayText", "microbit"], ["microbit_displayClear", "microbit"],
  ["microbit_whenTilted", "microbit"], ["microbit_isTilted", "microbit"],
  ["microbit_getTiltAngle", "microbit"], ["microbit_whenPinConnected", "microbit"],
]

export const SCRATCH3_OPCODES: Record<string, OpMeta> = Object.fromEntries(
  REFERENCE.map(([opcode, category]) => [opcode, { opcode, category }]),
)

/** Reference blocks Tosh deliberately does not emit yet, with the reason shown in the report. */
export const KNOWN_GAPS: Record<string, string> = {}

export function supportedOpcodes(): Set<string> {
  const out = new Set<string>(SPECIAL_OPCODES)
  for (const spec of Object.values(OPS)) out.add(spec.op)
  for (const spec of Object.values(DATA)) out.add(spec.op)
  for (const spec of Object.values(HATS)) out.add(spec.op)
  return out
}

export const SUPPORTED_OPCODES = supportedOpcodes()

export interface CoverageReport {
  supported: string[]
  missing: string[]
  stale: string[]
  wrong: string[]
}

export function coverage(): CoverageReport {
  const supported = SUPPORTED_OPCODES
  return {
    supported: [...supported].sort(),
    missing: Object.keys(SCRATCH3_OPCODES).filter(op => !supported.has(op) && !(op in KNOWN_GAPS)).sort(),
    stale: [...supported].filter(op => !(op in SCRATCH3_OPCODES)).sort(),
    wrong: Object.keys(KNOWN_GAPS).filter(op => supported.has(op)).sort(),
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!))

/** A self-contained page listing every Scratch block the compiler supports. */
export function renderCoverageHtml(): string {
  const { supported, missing } = coverage()
  const rows = Object.values(SCRATCH3_OPCODES)
    .sort((a, b) => a.category.localeCompare(b.category) || a.opcode.localeCompare(b.opcode))
    .map(b => {
      const ok = SUPPORTED_OPCODES.has(b.opcode)
      const gap = KNOWN_GAPS[b.opcode]
      return `<tr><td>${esc(b.category)}</td><td><code>${esc(b.opcode)}</code></td><td class="${ok ? "ok" : "no"}">${ok ? "yes" : gap ? "planned" : "missing"}</td></tr>`
    })
    .join("\n")
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Tosh3 block coverage</title>
<style>
body{font:15px/1.5 system-ui,sans-serif;margin:2rem auto;max-width:52rem;padding:0 1rem;color:#1f2937}
h1{font-size:1.6rem}code{font-family:ui-monospace,monospace;font-size:.9em}
table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:.3rem .5rem;border-bottom:1px solid #e5e7eb}
.ok{color:#166534;font-weight:600}.no{color:#b91c1c;font-weight:600}
p{color:#4b5563}
</style></head><body>
<h1>Tosh3 block coverage</h1>
<p>${supported.length} of ${Object.keys(SCRATCH3_OPCODES).length} Scratch 3 blocks supported${missing.length ? `; ${missing.length} missing` : ""}.</p>
<table><thead><tr><th>Category</th><th>Opcode</th><th>Supported</th></tr></thead><tbody>
${rows}
</tbody></table>
</body></html>`
}
