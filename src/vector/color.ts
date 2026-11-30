/** Colour helpers for the paint editors: hex <-> HSB (hue 0-360, saturation/brightness 0-100) and rgba strings. */
export interface HSB { h: number; s: number; b: number }

export function parseHex(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  let h = m[1]
  if (h.length === 3) h = [...h].map(c => c + c).join("")
  const n = parseInt(h, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export const toHex = (r: number, g: number, b: number) =>
  "#" + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")

export function rgbToHsb(r: number, g: number, b: number): HSB {
  r /= 255; g /= 255; b /= 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
  let h = 0
  if (d) {
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  return { h, s: max ? (d / max) * 100 : 0, b: max * 100 }
}

export function hsbToRgb({ h, s, b }: HSB): [number, number, number] {
  const S = s / 100, V = b / 100
  const c = V * S, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = V - c
  const [r, g, bl] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]
  return [(r + m) * 255, (g + m) * 255, (bl + m) * 255]
}

export const hexToHsb = (hex: string): HSB => {
  const rgb = parseHex(hex)
  return rgb ? rgbToHsb(...rgb) : { h: 0, s: 0, b: 0 }
}
export const hsbToHex = (c: HSB) => toHex(...hsbToRgb(c))

/** CSS rgba() for canvas drawing. "none" -> fully transparent. */
export function rgba(hex: string, alpha = 1): string {
  const rgb = hex === "none" ? null : parseHex(hex)
  return rgb ? `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${+alpha.toFixed(3)})` : "rgba(0, 0, 0, 0)"
}
