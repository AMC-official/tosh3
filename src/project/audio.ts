import { blobToDataUrl } from "./assets"
import type { Sound } from "./model"

function encodeWav(mono: Float32Array, rate: number): ArrayBuffer {
  const buf = new ArrayBuffer(44 + mono.length * 2)
  const v = new DataView(buf)
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  str(0, "RIFF"); v.setUint32(4, 36 + mono.length * 2, true); str(8, "WAVE")
  str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true)
  str(36, "data"); v.setUint32(40, mono.length * 2, true)
  mono.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true))
  return buf
}

/** Decode any browser-readable audio into one mono track plus its sample rate. */
async function decodeMono(source: Blob | string): Promise<{ mono: Float32Array; rate: number }> {
  const ctx = new AudioContext()
  try {
    const blob = typeof source === "string" ? await (await fetch(source)).blob() : source
    const ab = await ctx.decodeAudioData(await blob.arrayBuffer())
    const mono = new Float32Array(ab.length)
    for (let c = 0; c < ab.numberOfChannels; c++) {
      const ch = ab.getChannelData(c)
      for (let i = 0; i < ab.length; i++) mono[i] += ch[i] / ab.numberOfChannels
    }
    return { mono, rate: ab.sampleRate }
  } finally {
    ctx.close()
  }
}

/** Any browser-decodable audio (recording, mp3, ogg, wav...) -> 16-bit mono WAV, which Scratch can load. */
export async function soundFromBlob(blob: Blob, name: string): Promise<Sound> {
  const { mono, rate } = await decodeMono(blob)
  const wav = new Blob([encodeWav(mono, rate)], { type: "audio/wav" })
  return { name, dataUrl: await blobToDataUrl(wav), rate, samples: mono.length }
}

/** What an edit does to a sound: cut the silence at both ends, or fade its start or its end. */
export type SoundEdit = "trim" | "fadeIn" | "fadeOut"

/** Below this the samples count as silence when trimming (about -48 dB). */
const SILENT = 0.004
/** Seconds kept at each end when trimming, so the sound doesn't start with a click. */
const MARGIN = 0.01
/** Length of a fade, in seconds. */
const FADE = 0.5

function trim(mono: Float32Array, rate: number): Float32Array {
  let first = 0
  let last = mono.length - 1
  while (first <= last && Math.abs(mono[first]) < SILENT) first++
  while (last >= first && Math.abs(mono[last]) < SILENT) last--
  // nothing above the threshold: leave the sound alone rather than emptying it
  if (first > last) return mono
  const pad = Math.round(rate * MARGIN)
  const from = Math.max(0, first - pad)
  const to = Math.min(mono.length, last + 1 + pad)
  return mono.slice(from, to)
}

function fade(mono: Float32Array, rate: number, dir: "in" | "out"): Float32Array {
  const out = mono.slice()
  // a fade never covers more than half the sound, so it can't silence it
  const n = Math.min(Math.round(rate * FADE), Math.floor(out.length / 2))
  if (n < 2) return out
  for (let i = 0; i < n; i++) {
    const k = i / n
    if (dir === "in") out[i] *= k
    else out[out.length - 1 - i] *= k
  }
  return out
}

/** Apply a trim or a fade and hand back the edited sound, under the same name. */
export async function editSound(sound: Sound, edit: SoundEdit): Promise<Sound> {
  const { mono, rate } = await decodeMono(sound.dataUrl)
  const next = edit === "trim" ? trim(mono, rate) : fade(mono, rate, edit === "fadeIn" ? "in" : "out")
  const wav = new Blob([encodeWav(next, rate)], { type: "audio/wav" })
  return { name: sound.name, dataUrl: await blobToDataUrl(wav), rate, samples: next.length }
}
