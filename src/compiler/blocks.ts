/**
 * Scratch 2 selector (as produced by the grammar) -> Scratch 3 opcode.
 *
 * `args` consume the AST arguments in order. Kinds:
 *   n number | s string | b boolean | m mouth (substack) | C colour
 *   F:FIELD  value goes into a block field      FU:FIELD  same, upper-cased, spaces removed
 *   M:<menuOpcode>:<FIELD>  value goes into a menu shadow block
 * `extra` adds constant fields / menus that have no AST argument.
 */
export type Kind = string
export type Extra =
  | { field: string; value: string }
  | { menu: { input: string; op: string; field: string; value: string } }
export interface OpSpec { op: string; args: [name: string, kind: Kind][]; extra?: Extra[] }

const o = (op: string, args: [string, Kind][] = [], extra?: Extra[]): OpSpec => ({ op, args, extra })
const A = (...a: [string, Kind][]) => a

export const OPS: Record<string, OpSpec> = {
  // ---- motion
  "forward:": o("motion_movesteps", A(["STEPS", "n"])),
  "turnRight:": o("motion_turnright", A(["DEGREES", "n"])),
  "turnLeft:": o("motion_turnleft", A(["DEGREES", "n"])),
  "heading:": o("motion_pointindirection", A(["DIRECTION", "n"])),
  "pointTowards:": o("motion_pointtowards", A(["TOWARDS", "M:motion_pointtowards_menu:TOWARDS"])),
  "gotoX:y:": o("motion_gotoxy", A(["X", "n"], ["Y", "n"])),
  "gotoSpriteOrMouse:": o("motion_goto", A(["TO", "M:motion_goto_menu:TO"])),
  "glideSecs:to:": o("motion_glideto", A(["SECS", "n"], ["TO", "M:motion_glideto_menu:TO"])),
  "glideSecs:toX:y:elapsed:from:": o("motion_glidesecstoxy", A(["SECS", "n"], ["X", "n"], ["Y", "n"])),
  "changeXposBy:": o("motion_changexby", A(["DX", "n"])),
  "xpos:": o("motion_setx", A(["X", "n"])),
  "changeYposBy:": o("motion_changeyby", A(["DY", "n"])),
  "ypos:": o("motion_sety", A(["Y", "n"])),
  setRotationStyle: o("motion_setrotationstyle", A(["STYLE", "F:STYLE"])),
  bounceOffEdge: o("motion_ifonedgebounce"),
  xpos: o("motion_xposition"),
  ypos: o("motion_yposition"),
  heading: o("motion_direction"),

  // ---- looks
  "say:": o("looks_say", A(["MESSAGE", "s"])),
  "say:duration:elapsed:from:": o("looks_sayforsecs", A(["MESSAGE", "s"], ["SECS", "n"])),
  "think:": o("looks_think", A(["MESSAGE", "s"])),
  "think:duration:elapsed:from:": o("looks_thinkforsecs", A(["MESSAGE", "s"], ["SECS", "n"])),
  show: o("looks_show"),
  hide: o("looks_hide"),
  "lookLike:": o("looks_switchcostumeto", A(["COSTUME", "M:looks_costume:COSTUME"])),
  nextCostume: o("looks_nextcostume"),
  startScene: o("looks_switchbackdropto", A(["BACKDROP", "M:looks_backdrops:BACKDROP"])),
  startSceneAndWait: o("looks_switchbackdroptoandwait", A(["BACKDROP", "M:looks_backdrops:BACKDROP"])),
  nextScene: o("looks_nextbackdrop"),
  "changeGraphicEffect:by:": o("looks_changeeffectby", A(["EFFECT", "FU:EFFECT"], ["CHANGE", "n"])),
  "setGraphicEffect:to:": o("looks_seteffectto", A(["EFFECT", "FU:EFFECT"], ["VALUE", "n"])),
  filterReset: o("looks_cleargraphiceffects"),
  "changeSizeBy:": o("looks_changesizeby", A(["CHANGE", "n"])),
  "setSizeTo:": o("looks_setsizeto", A(["SIZE", "n"])),
  comeToFront: o("looks_gotofrontback", [], [{ field: "FRONT_BACK", value: "front" }]),
  "goBackByLayers:": o("looks_goforwardbackwardlayers", A(["NUM", "n"]), [{ field: "FORWARD_BACKWARD", value: "backward" }]),
  costumeIndex: o("looks_costumenumbername", [], [{ field: "NUMBER_NAME", value: "number" }]),
  costumeName: o("looks_costumenumbername", [], [{ field: "NUMBER_NAME", value: "name" }]),
  sceneName: o("looks_backdropnumbername", [], [{ field: "NUMBER_NAME", value: "name" }]),
  backgroundIndex: o("looks_backdropnumbername", [], [{ field: "NUMBER_NAME", value: "number" }]),
  scale: o("looks_size"),

  // ---- sound
  "playSound:": o("sound_play", A(["SOUND_MENU", "M:sound_sounds_menu:SOUND_MENU"])),
  "changeSoundEffect:by:": o("sound_changeeffectby", A(["EFFECT", "FU:EFFECT"], ["VALUE", "n"])),
  "setSoundEffect:to:": o("sound_seteffectto", A(["EFFECT", "FU:EFFECT"], ["VALUE", "n"])),
  "clearSoundEffects": o("sound_cleareffects"),
  doPlaySoundAndWait: o("sound_playuntildone", A(["SOUND_MENU", "M:sound_sounds_menu:SOUND_MENU"])),
  stopAllSounds: o("sound_stopallsounds"),
  "changeVolumeBy:": o("sound_changevolumeby", A(["VOLUME", "n"])),
  "setVolumeTo:": o("sound_setvolumeto", A(["VOLUME", "n"])),
  volume: o("sound_volume"),

  // ---- music extension
  playDrum: o("music_playDrumForBeats", A(["DRUM", "M:music_menu_DRUM:DRUM"], ["BEATS", "n"])),
  "rest:elapsed:from:": o("music_restForBeats", A(["BEATS", "n"])),
  "noteOn:duration:elapsed:from:": o("music_playNoteForBeats", A(["NOTE", "N"], ["BEATS", "n"])),
  "instrument:": o("music_setInstrument", A(["INSTRUMENT", "M:music_menu_INSTRUMENT:INSTRUMENT"])),
  "changeTempoBy:": o("music_changeTempo", A(["TEMPO", "n"])),
  "setTempoTo:": o("music_setTempo", A(["TEMPO", "n"])),
  tempo: o("music_getTempo"),

  // ---- translate extension
  "translate:to:": o("translate_getTranslate", A(["WORDS", "s"], ["LANGUAGE", "M:translate_menu_languages:languages"])),
  spokenLanguage: o("translate_getViewerLanguage"),

  // ---- text to speech extension
  "speak:": o("text2speech_speakAndWait", A(["WORDS", "s"])),
  "setVoice:": o("text2speech_setVoice", A(["VOICE", "M:text2speech_menu_voices:voices"])),
  setSpeechLanguage: o("text2speech_setLanguage", A(["LANGUAGE", "M:text2speech_menu_languages:languages"])),

  // ---- micro:bit extension
  "microbitTiltAngle:": o("microbit_getTiltAngle", A(["DIRECTION", "M:microbit_menu_tiltDirection:tiltDirection"])),
  "microbitButtonPressed:": o("microbit_isButtonPressed", A(["BTN", "M:microbit_menu_buttons:buttons"])),
  "microbitTilted:": o("microbit_isTilted", A(["DIRECTION", "M:microbit_menu_tiltDirectionAny:tiltDirectionAny"])),
  "displaySymbol:": o("microbit_displaySymbol", A(["MATRIX", "MATRIX"])),
  "displayText:": o("microbit_displayText", A(["TEXT", "s"])),
  clearDisplay: o("microbit_displayClear"),

  // ---- pen extension
  clearPenTrails: o("pen_clear"),
  stampCostume: o("pen_stamp"),
  putPenDown: o("pen_penDown"),
  putPenUp: o("pen_penUp"),
  "penColor:": o("pen_setPenColorToColor", A(["COLOR", "C"])),
  "changePenHueBy:": o("pen_changePenColorParamBy", A(["VALUE", "n"]), [{ menu: { input: "COLOR_PARAM", op: "pen_menu_colorParam", field: "colorParam", value: "color" } }]),
  "setPenHueTo:": o("pen_setPenColorParamTo", A(["VALUE", "n"]), [{ menu: { input: "COLOR_PARAM", op: "pen_menu_colorParam", field: "colorParam", value: "color" } }]),
  "changePenShadeBy:": o("pen_changePenColorParamBy", A(["VALUE", "n"]), [{ menu: { input: "COLOR_PARAM", op: "pen_menu_colorParam", field: "colorParam", value: "brightness" } }]),
  "setPenShadeTo:": o("pen_setPenColorParamTo", A(["VALUE", "n"]), [{ menu: { input: "COLOR_PARAM", op: "pen_menu_colorParam", field: "colorParam", value: "brightness" } }]),
  "changePenSizeBy:": o("pen_changePenSizeBy", A(["SIZE", "n"])),
  "penSize:": o("pen_setPenSizeTo", A(["SIZE", "n"])),

  // ---- events (hats with fields are special-cased in the builder)
  "broadcast:": o("event_broadcast", A(["BROADCAST_INPUT", "BC"])),
  doBroadcastAndWait: o("event_broadcastandwait", A(["BROADCAST_INPUT", "BC"])),

  // ---- control
  "wait:elapsed:from:": o("control_wait", A(["DURATION", "n"])),
  doRepeat: o("control_repeat", A(["TIMES", "n"], ["SUBSTACK", "m"])),
  doForever: o("control_forever", A(["SUBSTACK", "m"])),
  doIf: o("control_if", A(["CONDITION", "b"], ["SUBSTACK", "m"])),
  doIfElse: o("control_if_else", A(["CONDITION", "b"], ["SUBSTACK", "m"], ["SUBSTACK2", "m"])),
  doUntil: o("control_repeat_until", A(["CONDITION", "b"], ["SUBSTACK", "m"])),
  doWhile: o("control_while", A(["CONDITION", "b"], ["SUBSTACK", "m"])),
  doForEach: o("control_for_each", A(["VALUE", "n"], ["VARIABLE", "F:VARIABLE"], ["SUBSTACK", "m"])),
  doWaitUntil: o("control_wait_until", A(["CONDITION", "b"])),
  createCloneOf: o("control_create_clone_of", A(["CLONE_OPTION", "M:control_create_clone_of_menu:CLONE_OPTION"])),
  deleteClone: o("control_delete_this_clone"),

  // ---- sensing
  "touching:": o("sensing_touchingobject", A(["TOUCHINGOBJECTMENU", "M:sensing_touchingobjectmenu:TOUCHINGOBJECTMENU"])),
  "touchingColor:": o("sensing_touchingcolor", A(["COLOR", "C"])),
  "color:sees:": o("sensing_coloristouchingcolor", A(["COLOR", "C"], ["COLOR2", "C"])),
  "distanceTo:": o("sensing_distanceto", A(["DISTANCETOMENU", "M:sensing_distancetomenu:DISTANCETOMENU"])),
  doAsk: o("sensing_askandwait", A(["QUESTION", "s"])),
  answer: o("sensing_answer"),
  mousePressed: o("sensing_mousedown"),
  mouseX: o("sensing_mousex"),
  mouseY: o("sensing_mousey"),
  soundLevel: o("sensing_loudness"),
  setDragMode: o("sensing_setdragmode", A(["DRAG_MODE", "F:DRAG_MODE"])),
  getUserId: o("sensing_userid"),
  online: o("sensing_online"),
  timer: o("sensing_timer"),
  timerReset: o("sensing_resettimer"),
  "getAttribute:of:": o("sensing_of", A(["PROPERTY", "F:PROPERTY"], ["OBJECT", "M:sensing_of_object_menu:OBJECT"])),
  timeAndDate: o("sensing_current", A(["CURRENTMENU", "FU:CURRENTMENU"])),
  timestamp: o("sensing_dayssince2000"),
  getUserName: o("sensing_username"),
  setVideoState: o("videoSensing_videoToggle", A(["VIDEO_STATE", "M:videoSensing_menu_VIDEO_STATE:VIDEO_STATE"])),
  setVideoTransparency: o("videoSensing_setVideoTransparency", A(["TRANSPARENCY", "n"])),
  senseVideoMotion: o("videoSensing_videoOn", A(["ATTRIBUTE", "M:videoSensing_menu_ATTRIBUTE:ATTRIBUTE"], ["SUBJECT", "M:videoSensing_menu_SUBJECT:SUBJECT"])),

  // ---- operators
  "+": o("operator_add", A(["NUM1", "n"], ["NUM2", "n"])),
  "-": o("operator_subtract", A(["NUM1", "n"], ["NUM2", "n"])),
  "*": o("operator_multiply", A(["NUM1", "n"], ["NUM2", "n"])),
  "/": o("operator_divide", A(["NUM1", "n"], ["NUM2", "n"])),
  "%": o("operator_mod", A(["NUM1", "n"], ["NUM2", "n"])),
  rounded: o("operator_round", A(["NUM", "n"])),
  "computeFunction:of:": o("operator_mathop", A(["OPERATOR", "F:OPERATOR"], ["NUM", "n"])),
  "randomFrom:to:": o("operator_random", A(["FROM", "n"], ["TO", "n"])),
  "<": o("operator_lt", A(["OPERAND1", "s"], ["OPERAND2", "s"])),
  ">": o("operator_gt", A(["OPERAND1", "s"], ["OPERAND2", "s"])),
  "=": o("operator_equals", A(["OPERAND1", "s"], ["OPERAND2", "s"])),
  "&": o("operator_and", A(["OPERAND1", "b"], ["OPERAND2", "b"])),
  "|": o("operator_or", A(["OPERAND1", "b"], ["OPERAND2", "b"])),
  not: o("operator_not", A(["OPERAND", "b"])),
  "concatenate:with:": o("operator_join", A(["STRING1", "s"], ["STRING2", "s"])),
  "contains": o("operator_contains", A(["STRING1", "s"], ["STRING2", "s"])),
  "letter:of:": o("operator_letter_of", A(["LETTER", "n"], ["STRING", "s"])),
  "stringLength:": o("operator_length", A(["STRING", "s"])),
}

/** Hats. `field` kinds: "BC" = broadcast message, "FU" = upper-cased field, "F" = plain field, "n" = number input. */
export interface HatSpec { op: string; args: [name: string, kind: Kind][] }
export const HATS: Record<string, HatSpec> = {
  whenGreenFlag: { op: "event_whenflagclicked", args: [] },
  whenClicked: { op: "event_whenthisspriteclicked", args: [] },
  whenStageClicked: { op: "event_whenstageclicked", args: [] },
  whenTouching: { op: "event_whentouchingobject", args: [["TOUCHINGOBJECTMENU", "M:sensing_touchingobjectmenu:TOUCHINGOBJECTMENU"]] },
  whenCloned: { op: "control_start_as_clone", args: [] },
  whenKeyPressed: { op: "event_whenkeypressed", args: [["KEY_OPTION", "F:KEY_OPTION"]] },
  whenSceneStarts: { op: "event_whenbackdropswitchesto", args: [["BACKDROP", "F:BACKDROP"]] },
  whenSensorGreaterThan: { op: "event_whengreaterthan", args: [["WHENGREATERTHANMENU", "FU:WHENGREATERTHANMENU"], ["VALUE", "n"]] },
  whenIReceive: { op: "event_whenbroadcastreceived", args: [["BROADCAST_OPTION", "BCF"]] },
  whenMakeyKeyPressed: { op: "makeymakey_whenMakeyKeyPressed", args: [["KEY", "M:makeymakey_menu_KEY:KEY"]] },
  whenMakeyCodePressed: { op: "makeymakey_whenCodePressed", args: [["SEQUENCE", "M:makeymakey_menu_SEQUENCE:SEQUENCE"]] },
  whenMicrobitButton: { op: "microbit_whenButtonPressed", args: [["BTN", "M:microbit_menu_buttons:buttons"]] },
  whenMicrobitGesture: { op: "microbit_whenGesture", args: [["GESTURE", "M:microbit_menu_gestures:gestures"]] },
  whenMicrobitTilted: { op: "microbit_whenTilted", args: [["DIRECTION", "M:microbit_menu_tiltDirectionAny:tiltDirectionAny"]] },
  whenMicrobitPin: { op: "microbit_whenPinConnected", args: [["PIN", "M:microbit_menu_touchPins:touchPins"]] },
}

/** Data blocks: field = [FIELD, argIndex, "var"|"list"], inputs = [NAME, argIndex, kind] */
export interface DataSpec { op: string; fields: [string, number, "var" | "list"][]; inputs: [string, number, "n" | "s"][] }
const d = (op: string, fields: DataSpec["fields"], inputs: DataSpec["inputs"] = []): DataSpec => ({ op, fields, inputs })
export const DATA: Record<string, DataSpec> = {
  readVariable: d("data_variable", [["VARIABLE", 0, "var"]]),
  "setVar:to:": d("data_setvariableto", [["VARIABLE", 0, "var"]], [["VALUE", 1, "s"]]),
  "changeVar:by:": d("data_changevariableby", [["VARIABLE", 0, "var"]], [["VALUE", 1, "n"]]),
  "showVariable:": d("data_showvariable", [["VARIABLE", 0, "var"]]),
  "hideVariable:": d("data_hidevariable", [["VARIABLE", 0, "var"]]),
  "append:toList:": d("data_addtolist", [["LIST", 1, "list"]], [["ITEM", 0, "s"]]),
  "deleteLine:ofList:": d("data_deleteoflist", [["LIST", 1, "list"]], [["INDEX", 0, "n"]]),
  "itemNum:of:inList:": d("data_itemnumoflist", [["LIST", 1, "list"]], [["ITEM", 0, "s"]]),
  "contentsOfList:": d("data_listcontents", [["LIST", 0, "list"]]),
  "insert:at:ofList:": d("data_insertatlist", [["LIST", 2, "list"]], [["ITEM", 0, "s"], ["INDEX", 1, "n"]]),
  "setLine:ofList:to:": d("data_replaceitemoflist", [["LIST", 1, "list"]], [["INDEX", 0, "n"], ["ITEM", 2, "s"]]),
  "getLine:ofList:": d("data_itemoflist", [["LIST", 1, "list"]], [["INDEX", 0, "n"]]),
  "lineCountOfList:": d("data_lengthoflist", [["LIST", 0, "list"]]),
  "list:contains:": d("data_listcontainsitem", [["LIST", 0, "list"]], [["ITEM", 1, "s"]]),
  "showList:": d("data_showlist", [["LIST", 0, "list"]]),
  "hideList:": d("data_hidelist", [["LIST", 0, "list"]]),
}

export const NAMED_COLORS: Record<string, string> = {
  red: "#ff0000", orange: "#ff9900", yellow: "#ffee00", green: "#00cc00", blue: "#0066ff",
  purple: "#9933ff", black: "#000000", white: "#ffffff", pink: "#ff66cc", brown: "#8b5a2b",
}
