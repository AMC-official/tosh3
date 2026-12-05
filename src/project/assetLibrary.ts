import { svgDataUrl } from "./assets"
import { newId, type Costume, type Sound, type Target } from "./model"
import { makeSprite } from "./examples"

export type AssetKind = "costume" | "backdrop" | "sprite" | "sound"

export interface AssetEntry {
  id: string
  kind: AssetKind
  name: string
  category: string
  /** Thumbnail shown in the library grid (data URL). */
  thumb: string
  /** Build a fresh copy to insert into the project. */
  make: () => Costume | Sound | Target
}

// ---------- helpers ----------

const svgCostume = (name: string, svg: string, w: number, h: number): Costume => ({
  name, format: "svg", dataUrl: svgDataUrl(svg), cx: w / 2, cy: h / 2, res: 1,
})

/** Synthesise a tiny WAV so the library ships sounds without bundling base64. */
function synthWav(freq: number, duration: number, type: "sine" | "square" = "sine", fade = true): { dataUrl: string; samples: number; rate: number } {
  const rate = 22050
  const n = Math.floor(rate * duration)
  const buf = new ArrayBuffer(44 + n * 2)
  const view = new DataView(buf)
  const writeStr = (off: number, s: string) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)) }
  writeStr(0, "RIFF"); view.setUint32(4, 36 + n * 2, true); writeStr(8, "WAVE"); writeStr(12, "fmt "); view.setUint32(16, 16, true)
  view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true)
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); writeStr(36, "data"); view.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) {
    const t = i / rate
    const env = fade ? Math.min(1, (n - i) / (rate * 0.08)) : 1
    let v = Math.sin(2 * Math.PI * freq * t)
    if (type === "square") v = v >= 0 ? 1 : -1
    const sample = Math.max(-32767, Math.min(32767, v * 0.35 * env * 32767))
    view.setInt16(44 + i * 2, sample, true)
  }
  let binary = ""
  const bytes = new Uint8Array(buf)
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i])
  return { dataUrl: "data:audio/wav;base64," + btoa(binary), samples: n, rate }
}

function synthSound(name: string, freq: number, duration: number, type: "sine" | "square" = "sine"): Sound {
  const { dataUrl, samples, rate } = synthWav(freq, duration, type)
  return { name, dataUrl, rate, samples }
}

// ---------- costumes ----------

const S = (s: string) => s
const star = `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60" viewBox="0 0 60 60"><polygon points="30,4 36,22 56,22 40,34 46,54 30,42 14,54 20,34 4,22 24,22" fill="#f5c518" stroke="#b8860b" stroke-width="2" stroke-linejoin="round"/></svg>`
const heart = `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60" viewBox="0 0 60 60"><path d="M30 52 C10 38 4 26 4 18 C4 10 10 4 18 4 C24 4 28 8 30 12 C32 8 36 4 42 4 C50 4 56 10 56 18 C56 26 50 38 30 52Z" fill="#e5484d" stroke="#a62b30" stroke-width="2"/></svg>`
const arrow = `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60" viewBox="0 0 60 60"><path d="M8 26 L40 26 L40 16 L54 30 L40 44 L40 34 L8 34Z" fill="#4c97ff" stroke="#3373cc" stroke-width="2" stroke-linejoin="round"/></svg>`
const cloud = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="50" viewBox="0 0 80 50"><ellipse cx="28" cy="32" rx="22" ry="14" fill="#fff" stroke="#b0b0b0" stroke-width="2"/><ellipse cx="52" cy="28" rx="20" ry="16" fill="#fff" stroke="#b0b0b0" stroke-width="2"/><ellipse cx="40" cy="22" rx="18" ry="14" fill="#fff" stroke="#b0b0b0" stroke-width="2"/></svg>`
const sun = `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60" viewBox="0 0 60 60"><circle cx="30" cy="30" r="12" fill="#f5c518" stroke="#b8860b" stroke-width="2"/><g stroke="#f5c518" stroke-width="3" stroke-linecap="round"><line x1="30" y1="4" x2="30" y2="12"/><line x1="30" y1="48" x2="30" y2="56"/><line x1="4" y1="30" x2="12" y2="30"/><line x1="48" y1="30" x2="56" y2="30"/><line x1="12" y1="12" x2="17" y2="17"/><line x1="43" y1="43" x2="48" y2="48"/><line x1="12" y1="48" x2="17" y2="43"/><line x1="43" y1="17" x2="48" y2="12"/></g></svg>`
const apple = `<svg xmlns="http://www.w3.org/2000/svg" width="50" height="60" viewBox="0 0 50 60"><path d="M25 16 C10 16 4 28 4 40 C4 52 12 58 25 58 C38 58 46 52 46 40 C46 28 40 16 25 16Z" fill="#e5484d" stroke="#a62b30" stroke-width="2"/><path d="M25 16 C25 10 28 4 34 2" stroke="#5a3a1a" stroke-width="2" fill="none" stroke-linecap="round"/><ellipse cx="36" cy="6" rx="6" ry="3" fill="#3a8a3a" transform="rotate(-20 36 6)"/></svg>`
const fish = `<svg xmlns="http://www.w3.org/2000/svg" width="70" height="40" viewBox="0 0 70 40"><path d="M6 20 C14 6 40 6 54 20 C40 34 14 34 6 20Z" fill="#4c97ff" stroke="#3373cc" stroke-width="2"/><circle cx="46" cy="16" r="2.5" fill="#fff"/><path d="M54 20 L66 10 L66 30 Z" fill="#4c97ff" stroke="#3373cc" stroke-width="2" stroke-linejoin="round"/></svg>`
const butterfly = `<svg xmlns="http://www.w3.org/2000/svg" width="70" height="60" viewBox="0 0 70 60"><path d="M35 30 C20 10 4 14 6 30 C4 46 20 50 35 30Z" fill="#a78bfa" stroke="#7c3aed" stroke-width="2"/><path d="M35 30 C50 10 66 14 64 30 C66 46 50 50 35 30Z" fill="#a78bfa" stroke="#7c3aed" stroke-width="2"/><line x1="35" y1="20" x2="35" y2="42" stroke="#3f3a50" stroke-width="2"/></svg>`

const COSTUMES: AssetEntry[] = [
  { id: "lib-star", kind: "costume", name: "star", category: "Shapes", thumb: svgDataUrl(star), make: () => svgCostume("star", star, 60, 60) },
  { id: "lib-heart", kind: "costume", name: "heart", category: "Shapes", thumb: svgDataUrl(heart), make: () => svgCostume("heart", heart, 60, 60) },
  { id: "lib-arrow", kind: "costume", name: "arrow", category: "Shapes", thumb: svgDataUrl(arrow), make: () => svgCostume("arrow", arrow, 60, 60) },
  { id: "lib-sun", kind: "costume", name: "sun", category: "Nature", thumb: svgDataUrl(sun), make: () => svgCostume("sun", sun, 60, 60) },
  { id: "lib-cloud", kind: "costume", name: "cloud", category: "Nature", thumb: svgDataUrl(cloud), make: () => svgCostume("cloud", cloud, 80, 50) },
  { id: "lib-apple", kind: "costume", name: "apple", category: "Food", thumb: svgDataUrl(apple), make: () => svgCostume("apple", apple, 50, 60) },
  { id: "lib-fish", kind: "costume", name: "fish", category: "Animals", thumb: svgDataUrl(fish), make: () => svgCostume("fish", fish, 70, 40) },
  { id: "lib-butterfly", kind: "costume", name: "butterfly", category: "Animals", thumb: svgDataUrl(butterfly), make: () => svgCostume("butterfly", butterfly, 70, 60) },
]

// cat costumes reused from catAssets
import { CAT_COSTUME1, CAT_COSTUME2 } from "./catAssets"
const catThumb1 = svgDataUrl(CAT_COSTUME1)
const catThumb2 = svgDataUrl(CAT_COSTUME2)
COSTUMES.push(
  { id: "lib-cat1", kind: "costume", name: "cat", category: "Animals", thumb: catThumb1, make: () => ({ name: "costume1", format: "svg", dataUrl: svgDataUrl(CAT_COSTUME1), cx: 48, cy: 50, res: 1 }) },
  { id: "lib-cat2", kind: "costume", name: "cat walking", category: "Animals", thumb: catThumb2, make: () => ({ name: "costume2", format: "svg", dataUrl: svgDataUrl(CAT_COSTUME2), cx: 46, cy: 53, res: 1 }) },
)

// ---------- backdrops ----------
const stage = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="480" height="360" fill="#87ceeb"/><circle cx="400" cy="60" r="40" fill="#f5c518"/></svg>`
const grass = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="480" height="360" fill="#87ceeb"/><rect y="280" width="480" height="80" fill="#3a8a3a"/><circle cx="100" cy="80" r="30" fill="#fff" opacity=".8"/></svg>`
const space = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="480" height="360" fill="#0b1026"/><circle cx="60" cy="50" r="2" fill="#fff"/><circle cx="180" cy="120" r="1.5" fill="#fff"/><circle cx="320" cy="80" r="2" fill="#fff"/><circle cx="420" cy="200" r="1.5" fill="#fff"/><circle cx="240" cy="260" r="2" fill="#fff"/><circle cx="90" cy="300" r="1.5" fill="#fff"/><circle cx="380" cy="320" r="2" fill="#fff"/></svg>`
const grid = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="480" height="360" fill="#f4f4f5"/><g stroke="#d4d4d8" stroke-width="1">${Array.from({length:13},(_,i)=>`<line x1="${i*40}" y1="0" x2="${i*40}" y2="360"/>`).join("")}${Array.from({length:10},(_,i)=>`<line x1="0" y1="${i*40}" x2="480" y2="${i*40}"/>`).join("")}</g></svg>`

const BACKDROPS: AssetEntry[] = [
  { id: "lib-bd-sky", kind: "backdrop", name: "sky", category: "Nature", thumb: svgDataUrl(stage), make: () => ({ name: "backdrop1", format: "svg", dataUrl: svgDataUrl(stage), cx: 240, cy: 180, res: 1 }) },
  { id: "lib-bd-grass", kind: "backdrop", name: "grass", category: "Nature", thumb: svgDataUrl(grass), make: () => ({ name: "backdrop1", format: "svg", dataUrl: svgDataUrl(grass), cx: 240, cy: 180, res: 1 }) },
  { id: "lib-bd-space", kind: "backdrop", name: "space", category: "Space", thumb: svgDataUrl(space), make: () => ({ name: "backdrop1", format: "svg", dataUrl: svgDataUrl(space), cx: 240, cy: 180, res: 1 }) },
  { id: "lib-bd-grid", kind: "backdrop", name: "grid", category: "Shapes", thumb: svgDataUrl(grid), make: () => ({ name: "backdrop1", format: "svg", dataUrl: svgDataUrl(grid), cx: 240, cy: 180, res: 1 }) },
]

// ---------- sprites ----------
const SPRITES: AssetEntry[] = [
  { id: "lib-sp-cat", kind: "sprite", name: "Cat", category: "Animals", thumb: catThumb1, make: () => makeSprite("Cat", "Cat") },
  { id: "lib-sp-ball", kind: "sprite", name: "Ball", category: "Shapes", thumb: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><circle cx="30" cy="30" r="27" fill="#e5484d" stroke="#a62b30" stroke-width="3"/></svg>`), make: () => makeSprite("Ball", "Ball") },
  { id: "lib-sp-turtle", kind: "sprite", name: "Turtle", category: "Animals", thumb: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="50" height="40"><path d="M0 0 L50 20 L0 40 L12 20Z" fill="#4c97ff" stroke="#3373cc" stroke-width="2"/></svg>`), make: () => makeSprite("Turtle", "Turtle") },
]

// ---------- sounds ----------
const meow = synthSound("Meow", 440, 0.4, "sine")
const beep = synthSound("Beep", 880, 0.15, "square")
const pop = synthSound("Pop", 660, 0.12, "sine")
const chime = synthSound("Chime", 523, 0.6, "sine")
const SOUNDS: AssetEntry[] = [
  { id: "lib-snd-meow", kind: "sound", name: "Meow", category: "Animals", thumb: "", make: () => ({ ...meow, name: "Meow" }) },
  { id: "lib-snd-beep", kind: "sound", name: "Beep", category: "Effects", thumb: "", make: () => ({ ...beep, name: "Beep" }) },
  { id: "lib-snd-pop", kind: "sound", name: "Pop", category: "Effects", thumb: "", make: () => ({ ...pop, name: "Pop" }) },
  { id: "lib-snd-chime", kind: "sound", name: "Chime", category: "Music", thumb: "", make: () => ({ ...chime, name: "Chime" }) },
]

export const ASSET_LIBRARY: AssetEntry[] = [...COSTUMES, ...BACKDROPS, ...SPRITES, ...SOUNDS]

export const ASSET_CATEGORIES = ["All", "Costumes", "Backdrops", "Sprites", "Sounds"] as const
export type AssetCategory = (typeof ASSET_CATEGORIES)[number]

export function kindCategory(kind: AssetKind): AssetCategory {
  switch (kind) {
    case "costume": return "Costumes"
    case "backdrop": return "Backdrops"
    case "sprite": return "Sprites"
    case "sound": return "Sounds"
  }
}
