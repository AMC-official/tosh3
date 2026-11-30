import { StateEffect, StateField } from "@codemirror/state"
import type { CustomDef } from "../lang/defs"

/** Names the editor should know about: this sprite's variables, lists and custom blocks. */
export interface EditorDefs { vars: string[]; lists: string[]; custom: CustomDef[] }

export const setDefs = StateEffect.define<EditorDefs>()
export const defsField = StateField.define<EditorDefs>({
  create: () => ({ vars: [], lists: [], custom: [] }),
  update(value, tr) {
    for (const e of tr.effects) if (e.is(setDefs)) return e.value
    return value
  },
})
