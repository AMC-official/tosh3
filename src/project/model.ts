export interface Costume {
  name: string
  format: "svg" | "png"
  dataUrl: string
  cx: number // rotation centre, in image pixels
  cy: number
  res: number // bitmap resolution (png only)
}
export interface Sound {
  name: string
  dataUrl: string // audio/wav
  rate: number
  samples: number
}
export type RotationStyle = "all around" | "left-right" | "don't rotate"

export interface Target {
  id: string
  name: string
  isStage: boolean
  code: string
  vars: string[]  // "for this sprite"
  lists: string[]
  costumes: Costume[]
  sounds: Sound[]
  x: number
  y: number
  size: number
  direction: number
  rotationStyle?: RotationStyle
  visible: boolean
  /** index of the costume shown at the start (Scratch's currentCostume) */
  current?: number
}
export interface Project {
  targets: Target[] // targets[0] is the Stage
  globalVars: string[] // "for all sprites"
  globalLists: string[]
}

export const uniqueName = (base: string, taken: string[]): string => {
  if (!taken.includes(base)) return base
  let i = 2
  while (taken.includes(`${base}${i}`)) i++
  return `${base}${i}`
}
export const newId = () => "t" + Math.random().toString(36).slice(2, 9)
