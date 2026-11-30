import { svgDataUrl } from "./assets"
import { CAT_COSTUME1, CAT_COSTUME2, CAT_MEOW_WAV_BASE64 } from "./catAssets"
import { newId, type Costume, type Project, type Target } from "./model"

const svgCostume = (name: string, svg: string, w: number, h: number): Costume => ({
  name, format: "svg", dataUrl: svgDataUrl(svg), cx: w / 2, cy: h / 2, res: 1,
})

const ball = `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><circle cx="30" cy="30" r="27" fill="#e5484d" stroke="#a62b30" stroke-width="3"/><path d="M12 22 q8 -12 22 -10" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="4" stroke-linecap="round"/></svg>`
const turtle = `<svg xmlns="http://www.w3.org/2000/svg" width="50" height="40"><path d="M0 0 L50 20 L0 40 L12 20Z" fill="#4c97ff" stroke="#3373cc" stroke-width="2"/></svg>`
const backdrop = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="480" height="360" fill="#fff"/></svg>`

export const SPRITE_KINDS = ["Cat", "Ball", "Turtle", "Empty (paint)"] as const
const meow = () => ({ name: "Meow", dataUrl: "data:audio/wav;base64," + CAT_MEOW_WAV_BASE64, rate: 44100, samples: 37376 })
export type SpriteKind = (typeof SPRITE_KINDS)[number]

export function makeSprite(kind: SpriteKind, name: string, x = 0): Target {
  const base = { id: newId(), name, isStage: false, vars: [], lists: [], sounds: [] as Target["sounds"], x, y: 0, size: 100, direction: 90, visible: true }
  switch (kind) {
    case "Cat":
      return {
        ...base,
        // the default Scratch cat: same costumes, rotation centres and sound as Scratch's Sprite1
        costumes: [
          { name: "costume1", format: "svg", dataUrl: svgDataUrl(CAT_COSTUME1), cx: 48, cy: 50, res: 1 },
          { name: "costume2", format: "svg", dataUrl: svgDataUrl(CAT_COSTUME2), cx: 46, cy: 53, res: 1 },
        ],
        sounds: [meow()],
        code: "when flag clicked\nsay 'Hello!' for 2 secs\nplay sound 'Meow'\nrepeat 10\n  move 10 steps\n  next costume\n  wait 0.2 secs\nend\n",
      }
    case "Ball":
      return { ...base, costumes: [svgCostume("ball", ball, 60, 60)], code: "when flag clicked\nforever\n  move 5 steps\n  if on edge, bounce\nend\n" }
    case "Turtle":
      return { ...base, costumes: [svgCostume("turtle", turtle, 50, 40)], code: "" }
    default:
      return { ...base, costumes: [{ name: "costume1", format: "svg", dataUrl: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"/>`), cx: 1, cy: 1, res: 1 }], code: "" }
  }
}

export function defaultProject(): Project {
  const stage: Target = {
    id: "stage", name: "Stage", isStage: true, code: "", vars: [], lists: [], sounds: [], x: 0, y: 0, size: 100, direction: 90, visible: true,
    costumes: [svgCostume("backdrop1", backdrop, 480, 360)],
  }
  return { targets: [stage, makeSprite("Cat", "Cat")], globalVars: [], globalLists: [] }
}

/** Examples replace the selected sprite's code; `vars` are declared (for all sprites) if missing. */
export const EXAMPLES: Record<string, { code: string; vars?: string[] }> = {
  Hello: { code: "when flag clicked\nsay 'Hello!' for 2 secs\n" },
  "Space to say": { code: "when flag clicked\nforever\n  if key space pressed? then\n    say 'Hello'\n  end\nend\n" },
  Square: { code: "when flag clicked\nrepeat 4\n  move 80 steps\n  turn right 90 degrees\n  wait 0.5 secs\nend\n" },
  Variables: {
    vars: ["score"],
    code: "when flag clicked\nset score to 0\nrepeat 5\n  change score by 1\n  say (score) for 0.5 secs\nend\n",
  },
  "Graphic effect": { code: "when flag clicked\nrepeat 20\n  change color effect by 25\n  wait 0.1 secs\nend\nclear graphic effects\n" },
  "Pen spiral": {
    code: "when flag clicked\nclear\ngo to x: 0 y: 0\nset pen color to #e5484d\nset pen size to 3\npen down\nrepeat 60\n  move 5 steps\n  turn right 15 degrees\n  change pen hue by 4\nend\npen up\n",
  },
  Broadcast: {
    code: "when flag clicked\nwait 1 secs\nbroadcast 'go'\n\nwhen I receive 'go'\nsay 'Got it!' for 1 secs\n",
  },
  "Custom block": {
    code: "define wiggle (steps)\n  turn right 15 degrees\n  move (steps) steps\n  turn left 15 degrees\nend\n\nwhen flag clicked\nrepeat 4\n  wiggle 10\nend\n",
  },
}
