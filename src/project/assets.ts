export const svgDataUrl = (svg: string) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg)

export async function dataUrlBytes(url: string): Promise<Uint8Array> {
  return new Uint8Array(await (await fetch(url)).arrayBuffer())
}

/** 32 hex chars from SHA-256: a stable, content-based asset id. */
export async function hash32(bytes: Uint8Array): Promise<string> {
  // copy into a plain ArrayBuffer: digest() takes BufferSource, and a Uint8Array may sit on a SharedArrayBuffer
  const buf = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(buf).set(bytes)
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", buf))
  return Array.from(d.slice(0, 16), b => b.toString(16).padStart(2, "0")).join("")
}

export const blobToDataUrl = (b: Blob): Promise<string> =>
  new Promise((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(r.result as string)
    r.onerror = () => rej(r.error)
    r.readAsDataURL(b)
  })

export const loadImage = (url: string): Promise<HTMLImageElement> =>
  new Promise((res, rej) => {
    const i = new Image()
    i.onload = () => res(i)
    i.onerror = () => rej(new Error("Could not read image"))
    i.src = url
  })

export async function dataUrlText(url: string): Promise<string> {
  return (await fetch(url)).text()
}
