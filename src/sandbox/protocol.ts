/** postMessage protocol between Player.tsx (parent) and the sandboxed iframe (public/sandbox/sandbox-main.js). */
import type { RotationStyle } from "../project/model"

/**
 * Message limits shared by the host and the stage. The stage runs as a classic script
 * (public/sandbox/sandbox-main.js) and mirrors these numbers there, in the block marked
 * "limits that keep a project …", so a message can never grow unbounded in either direction.
 */
export const MAX_LOG_TEXT = 2000
export const MAX_ANSWER_TEXT = 4000
export const MAX_WATCHERS = 100

/** Log levels the console understands. `event` = engine lifecycle / state change. */
export type LogLevel = "say" | "think" | "info" | "event" | "warn" | "error"

/** Sprite properties that can be changed live, without reloading the project. */
export interface SpritePatch {
  name?: string
  x?: number
  y?: number
  size?: number
  direction?: number
  visible?: boolean
  rotationStyle?: RotationStyle
}

/** A variable pinned onto the stage while the project runs. */
export interface Watcher {
  key: string // "scope:name:owner", so the parent can match a value to its row
  label: string // what the chip shows, e.g. "Score" or "Cat.Score"
  scope: "global" | "local"
  name: string
  sprite?: string // the sprite owning a local variable
}

export type ToSandbox =
  | { type: "origin"; origin: string } // host announces its origin so the sandbox can target postMessage safely
  | { type: "boot"; scripts: { name: string; source: string }[] } // stage scripts the app fetched for the frame (see Player)
  | { type: "load"; buffer: ArrayBuffer; autostart?: boolean }
  | { type: "run" }   // vm.greenFlag()
  | { type: "stop" }  // vm.stopAll()
  | { type: "pause" } // stop stepping the runtime
  | { type: "resume" }
  | { type: "patch"; name: string; props: SpritePatch } // update a sprite on the live VM
  | { type: "key"; key: string; isDown: boolean }
  | { type: "answer"; text: string } // reply to `ask … and wait`
  | { type: "watch"; vars: Watcher[] } // the variables shown on the stage (empty = none)
  | { type: "convert"; id: number; buffer: ArrayBuffer } // load any Scratch file (.sb/.sb2/.sb3) in the VM and send back an .sb3

export type FromSandbox =
  | { type: "status"; text: string } // boot progress, shown next to the stage controls
  | { type: "ready" }
  | { type: "scriptError"; name: string } // a script the frame loaded (or was sent) could not be used
  | { type: "booted" } // the scripts the app sent have run
  | { type: "started" } // the green flag was pressed in the VM
  | { type: "converted"; id: number; buffer: ArrayBuffer }
  | { type: "convertError"; id: number; message: string }
  | { type: "loaded" }
  | { type: "ask"; question: string | null } // null = prompt finished
  | { type: "log"; level: LogLevel; text: string; sprite?: string }
  | { type: "values"; values: { key: string; text: string }[] } // current value of every watched variable
