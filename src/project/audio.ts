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

/** Any browser-decodable audio (recording, mp3, ogg, wav...) -> 16-bit mono WAV, which Scratch can load. */
export async function soundFromBlob(blob: Blob, name: string): Promise<Sound> {
  const ctx = new AudioContext()
  try {
    const ab = await ctx.decodeAudioData(await blob.arrayBuffer())
    const mono = new Float32Array(ab.length)
    for (let c = 0; c < ab.numberOfChannels; c++) {
      const ch = ab.getChannelData(c)
      for (let i = 0; i < ab.length; i++) mono[i] += ch[i] / ab.numberOfChannels
    }
    const wav = new Blob([encodeWav(mono, ab.sampleRate)], { type: "audio/wav" })
    return { name, dataUrl: await blobToDataUrl(wav), rate: ab.sampleRate, samples: ab.length }
  } finally {
    ctx.close()
  }
}
