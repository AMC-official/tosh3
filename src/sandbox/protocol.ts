/** postMessage protocol between Player.tsx (parent) and the sandboxed iframe (public/sandbox/sandbox-main.js). */
import type { RotationStyle } from "../project/model"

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

export type ToSandbox =
  | { type: "load"; buffer: ArrayBuffer; autostart?: boolean }
  | { type: "run" }   // vm.greenFlag()
  | { type: "stop" }  // vm.stopAll()
  | { type: "pause" } // stop stepping the runtime
  | { type: "resume" }
  | { type: "patch"; name: string; props: SpritePatch } // update a sprite on the live VM
  | { type: "key"; key: string; isDown: boolean }
  | { type: "answer"; text: string } // reply to `ask … and wait`
  | { type: "convert"; id: number; buffer: ArrayBuffer } // load any Scratch file (.sb/.sb2/.sb3) in the VM and send back an .sb3

export type FromSandbox =
  | { type: "status"; text: string } // boot progress, shown next to the stage controls
  | { type: "ready" }
  | { type: "started" } // the green flag was pressed in the VM
  | { type: "converted"; id: number; buffer: ArrayBuffer }
  | { type: "convertError"; id: number; message: string }
  | { type: "loaded" }
  | { type: "ask"; question: string | null } // null = prompt finished
  | { type: "log"; level: LogLevel; text: string; sprite?: string }
