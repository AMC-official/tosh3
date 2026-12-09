import { test } from "node:test"
import assert from "node:assert/strict"
import JSZip from "jszip"
import { buildSb3 } from "../src/compiler/sb3"

const mp3DataUrl = "data:audio/mpeg;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMA=="

test("an mp3 data URL yields dataFormat mp3 and a .mp3 asset", async () => {
  const project = {
    targets: [{
      id: "t1", name: "Sprite1", isStage: false, code: "", vars: [], lists: [],
      costumes: [], sounds: [{ name: "s", dataUrl: mp3DataUrl, rate: 44100, samples: 100 }],
      x: 0, y: 0, size: 100, direction: 90, visible: true,
    }],
    globalVars: [], globalLists: [],
  } as any
  const r = await buildSb3(project)
  assert.equal(r.ok, true)
  if (!r.ok) return
  const zip = await JSZip.loadAsync(r.buffer)
  const pj = JSON.parse(await zip.file("project.json")!.async("string"))
  const sound = pj.targets[0].sounds[0]
  assert.equal(sound.dataFormat, "mp3")
  assert.match(sound.md5ext, /\.mp3$/)
  const assetName = sound.md5ext
  assert.ok(zip.file(assetName), `asset ${assetName} should exist`)
})