# Tosh3 desktop and Android shells (Tauri 2)

The web app in `../src` is the application. This folder wraps it in a Tauri 2
shell so it can ship as a desktop binary and an Android app. Nothing here is
needed for the web build (`npm run build`), and the release workflow in
`.github/workflows/release.yml` does not touch it.

The Tauri CLI is not a project dependency, so call it through `npx` (or install
`@tauri-apps/cli` yourself):

```bash
npx @tauri-apps/cli@2 <command>
```

The `tauri` script in `package.json` exists because the Android Gradle plugin
shells out to `npm run tauri android android-studio-script` during
`tauri android build`. That needs the CLI installed locally:

```bash
npm install --no-save "@tauri-apps/cli@^2"
```

which is what CI does before building the APK.

## Layout

```
tauri.conf.json          window, bundle, icon and frontend settings
Cargo.toml               tauri 2 + serde; lib crate-type is mobile-ready
src/main.rs              desktop entry point
src/lib.rs               shared run(), #[mobile_entry_point] for Android/iOS
capabilities/default.json minimal core permissions (the app registers no commands)
icons/                   generated from public/tosh3-logo.svg
gen/                     generated Android project (gitignored)
```

`build.frontendDist` points at `../dist`, and `beforeBuildCommand` runs
`npm run build`, so a shell build always compiles the current frontend.
`build.devUrl` is Vite's default port, 5173.

The app loads the frontend from the Tauri asset protocol at the origin root,
so the existing root-absolute URLs (`/sandbox/index.html`, `/vendor/*.js`)
resolve unchanged. The stage iframe keeps working because Scratch's bundles are
plain classic scripts.

## Desktop

| Target | Prerequisites | Output (`src-tauri/target/release/bundle/`) |
| --- | --- | --- |
| Windows 10+ | MSVC build tools, WebView2 (preinstalled on 10/11) | `.msi`, NSIS `.exe` |
| macOS 10.15+ | Xcode command line tools | `.app`, `.dmg` (add `--target universal-apple-darwin` for Intel + Apple Silicon) |
| Linux | `libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libayatana-appindicator3-dev patchelf` | `.deb`, `.rpm`, `.AppImage` |

```bash
npx @tauri-apps/cli@2 dev     # desktop dev window against the Vite dev server
npx @tauri-apps/cli@2 build   # release binary + installers
```

Build Linux packages on the oldest distribution you support (Ubuntu 22.04 is the
usual baseline) — a newer glibc produces binaries that will not start on older
systems.

CI builds the Linux AppImage for amd64 and arm64 on every push/PR that
touches the shell and attaches both to the release on a `v*` tag (see
[CI](#ci) below). 32-bit x86 (i686) builds were deprecated due to
unreliable cross-compilation of the GTK/WebKit stack. A local
`npx tauri build` still produces `.deb`, `.rpm` and an AppImage for the host
architecture only.

### FreeBSD

Tauri builds and runs on FreeBSD. The `tauri`, `tauri-runtime`,
`tauri-runtime-wry`, `tauri-build` and `tauri-cli` crates all carry
`target_os = "freebsd"` next to Linux for GTK/WebKitGTK, the BSD runtime fixes
landed in [tauri#14700](https://github.com/tauri-apps/tauri/pull/14700), and the
config schema documents GTK/identifier behaviour for
"Linux / FreeBSD / DragonFly / NetBSD / OpenBSD". It is community-maintained
rather than listed in the official platform matrix, so FreeBSD bugs get fixed by
contributors ([tauri#12735](https://github.com/tauri-apps/tauri/issues/12735)).

```bash
pkg install rust node20 npm-node20 gtk3 webkit2-gtk_41 librsvg2 libxdo libayatana-appindicator
npm ci
cd src-tauri && cargo build --release
```

That produces `src-tauri/target/release/tosh3`. The one part that does **not**
work is bundling: tauri-bundler only has deb/rpm/appimage/pacman, msi/nsis and
app/dmg package types, so `tauri build` needs `--no-bundle` on FreeBSD.

```bash
# The npm CLI has no FreeBSD binary and tauri-bundler does not compile on
# FreeBSD, so build the frontend and the binary without the CLI.
npm run build:tauri
cd src-tauri && cargo build --release
```

`scripts/release-freebsd.sh` does the whole release in one step: it checks the
host, runs `npm ci`, builds with `--no-bundle`, and writes
`release/tosh3-freebsd-amd64.tar.gz` (binary, `LICENSE`, `README.md`,
`INSTALL.txt`) plus a `SHA256SUMS` line.

```bash
sh scripts/release-freebsd.sh

# also attach it to a release
UPLOAD_TAG=v0.9.0b-r2 sh scripts/release-freebsd.sh
```

Set `SKIP_INSTALL=1` to reuse an existing `node_modules`. A port Makefile or a
`.pkg` is still a manual step. If a transitive crate lags behind the BSD cfgs,
patch that crate locally; the tauri crates themselves handle FreeBSD.

## Android (experimental)

The Android app is the experimental target here — the desktop builds above and
the web app are the supported ones. It is the only mobile shell CI builds for
now, so Android breakage shows up there first.

Requirements:

- JDK 17
- Android SDK (platform 34, build-tools 34) and NDK `27.0.12077973`
- `ANDROID_HOME` pointing at the SDK, plus a Rust Android target

```bash
export JAVA_HOME=/path/to/jdk-17
export ANDROID_HOME=$HOME/Android/Sdk
export NDK_HOME=$ANDROID_HOME/ndk/27.0.12077973
rustup target add aarch64-linux-android

npx @tauri-apps/cli@2 android init --ci     # once; writes src-tauri/gen/android
npx @tauri-apps/cli@2 android dev           # run on a device/emulator
npx @tauri-apps/cli@2 android build --apk --target aarch64
```

The APK lands in `src-tauri/gen/android/app/build/outputs/apk/`. `gen/android`
is gitignored and regenerated by `android init` (the same call the CI workflow
makes), so local customisations to the Gradle project are not tracked.

`tauri android init` writes a stock `app/build.gradle.kts` without a
`signingConfigs` block, so a plain release build is `*-release-unsigned.apk`.
The APK is signed after the Gradle build instead: `.github/workflows/android.yml`
zipaligns and runs `apksigner` from build-tools on that unsigned APK, then
attaches the result to the GitHub release as `tosh3-android.apk` on a `v*` tag
push (the fixed name `docs/index.html` links to). Local builds stay unsigned.

### Release signing (stable upload keystore)

`android.yml` signs every APK it publishes. Android identifies an app by its
signing certificate, so releases only upgrade in place when they share one
keystore. Set these four repository secrets once and every tagged build signs
with it:

1. Create the keystore with the JDK's `keytool`, outside the repository:

   ```bash
   keytool -genkeypair -v -keystore tosh3-upload.jks -storetype PKCS12 \
     -alias upload -keyalg RSA -keysize 4096 -validity 10000 \
     -dname "CN=Tosh3, O=Tosh3, C=US"
   ```

   `keytool` asks for the store password (at least 6 characters) and the key
   password; press Enter for the key password to reuse the store password.

2. Back up the `.jks` file and both passwords somewhere durable. If the keystore
   is lost, no future build can update an installed tosh3 — only replace it after
   an uninstall.

3. Base64-encode it for the secret, as a single line:

   ```bash
   base64 -w0 tosh3-upload.jks > tosh3-upload.jks.b64   # macOS: base64 -i tosh3-upload.jks -o tosh3-upload.jks.b64
   ```

   On Windows PowerShell:

   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("tosh3-upload.jks")) | Set-Content tosh3-upload.jks.b64
   ```

   Paste from the `.b64` file rather than the terminal so the secret has no
   stray newlines.

4. In the repository, open **Settings → Secrets and variables → Actions → New
   repository secret** and add all four:

   | Secret | Value |
   | --- | --- |
   | `ANDROID_KEYSTORE_B64` | base64 of `tosh3-upload.jks`, one line |
   | `ANDROID_KEYSTORE_PASSWORD` | the store password |
   | `ANDROID_KEY_ALIAS` | the key alias (`upload` above) |
   | `ANDROID_KEY_PASSWORD` | the key password |

5. Push a `v*` tag and check the "Sign and stage APK" step in the run log: it
   should print `Signer #1 certificate DN: CN=Tosh3, O=Tosh3, C=US` and no
   `ANDROID_KEYSTORE_B64 is not set` warning. Verify the published asset with
   `apksigner verify --print-certs tosh3-android.apk`; the next release then
   installs over the previous one.

6. Optional but recommended: pin the certificate so a wrong keystore fails the
   build. Read the digest from the keystore you are about to upload:

   ```bash
   keytool -list -v -keystore tosh3-upload.jks -alias upload \
     | grep 'SHA256:'   # 64 hex chars, colons are fine
   ```

   Add it as a **repository variable** (same Settings page, **Variables** tab, not
   Secrets): `ANDROID_CERT_SHA256`. The "Check signing certificate fingerprint"
   step then compares it with the signed APK and fails the tag build when the
   keystore secrets hold a different key. While the variable is unset the step
   only prints a notice and the build continues.

The four secrets are required for a `v*` tag: the "Check release signing
secrets" step fails the run when any is missing, so a tag never publishes an
APK signed with a throwaway key. Pull requests and branch builds still succeed
and upload the unsigned APK as an artifact. Releases up to and including v0.6.3
were signed with a per-build key (`CN=tosh3 ephemeral CI key`), so they cannot
upgrade an installed copy: uninstall tosh3 once before installing the first
build signed with the stable keystore. Never publish a debug-signed APK.

### CI

`.github/workflows/android.yml` builds the experimental Android shell (arm64) on
every push/PR that touches the frontend or `src-tauri/`, and uploads the APK as
an artifact. `.github/workflows/linux.yml` builds the desktop Linux AppImage for
amd64 and arm64 on GitHub's ARM runner, so the repository must be public), uploads each as an artifact, and on a
`v*` tag attaches all three to the release and adds them to `SHA256SUMS`.
Windows, macOS and FreeBSD shells are still built locally.

## Icons

`icons/` (desktop, Android and iOS) was generated from the square app logo with:

```bash
npx @tauri-apps/cli@2 icon public/tosh3-logo.svg
```

`tauri android init` writes the stock Tauri icon into the generated project
instead of `icons/android` (tauri#14050), so `.github/workflows/android.yml`
copies `icons/android/` over `gen/android/app/src/main/res/` after init and
fails the build if any mipmap differs. Run the same copy after a local
`tauri android init`, or the APK you build locally carries the Tauri icon.

## Microphone

The Sounds tab records through the WebView's `getUserMedia`, which Android grants
in two layers. `tauri android init` writes a manifest that declares only
`INTERNET`, and Android denies the WebView's runtime `RECORD_AUDIO` request
outright when the manifest does not declare it, so the Record button could only
report "Microphone unavailable or permission denied". `gen/android` is
gitignored and regenerated by every init, so the permissions are re-applied after
init instead of committed there:

```bash
npx @tauri-apps/cli@2 android init --ci
node scripts/android-permissions.mjs   # RECORD_AUDIO + MODIFY_AUDIO_SETTINGS
```

`.github/workflows/android.yml` runs the same script after init. On the web the
same button needs a secure page (HTTPS or localhost) and the browser's
microphone permission; the Sounds tab names whichever one is missing.
