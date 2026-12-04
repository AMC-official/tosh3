// `tauri android init` writes a fresh AndroidManifest.xml from the Tauri
// template (only INTERNET), and src-tauri/gen/ is gitignored, so the permissions
// cannot be committed there: re-apply them after every init with this script
// (see the "Microphone" section in src-tauri/README.md and the Android workflow).
//
// Android grants a WebView getUserMedia() request in two layers. The WebView hands
// the request to wry's WebChromeClient, which asks the app for the runtime
// RECORD_AUDIO permission and grants the capture only if that is granted. Android
// denies a runtime request outright when the manifest does not declare it, so
// without these entries the Record button in the Sounds tab can only report
// "Microphone unavailable or permission denied".
import { readFileSync, writeFileSync } from "node:fs"

const manifest = "src-tauri/gen/android/app/src/main/AndroidManifest.xml"

// MODIFY_AUDIO_SETTINGS is requested by wry together with RECORD_AUDIO (it is
// what lets the WebView take audio focus); without it the capture fails even
// after the user allows the microphone.
const permissions = [
  ["android.permission.RECORD_AUDIO", "record a sound in the Sounds tab"],
  ["android.permission.MODIFY_AUDIO_SETTINGS", "hand the microphone to the WebView"],
]
// required="false": the app still installs on a device without a microphone.
const microphone =
  '<uses-feature android:name="android.hardware.microphone" android:required="false" />'

let xml = readFileSync(manifest, "utf8")
const lines = permissions
  .filter(([name]) => !xml.includes(`android:name="${name}"`))
  .map(([name]) => `    <uses-permission android:name="${name}" />`)
if (!xml.includes("android.hardware.microphone")) lines.push(`    ${microphone}`)

if (!lines.length) {
  console.log(`${manifest}: microphone permissions already present`)
} else {
  // The template starts with <manifest ...> followed by its <uses-permission>
  // lines; insert right after the opening tag so the file stays conventional.
  const open = xml.match(/^<manifest\b[^>]*>\n/m)
  if (!open) {
    console.error(`${manifest}: no opening <manifest> tag to insert after`)
    process.exit(1)
  }
  xml = xml.replace(open[0], `${open[0]}${lines.join("\n")}\n`)
  writeFileSync(manifest, xml)
  console.log(`${manifest}: added ${lines.length} microphone entries`)
}
