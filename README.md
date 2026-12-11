# Tosh3
[![Release](https://img.shields.io/badge/release-v0.9.0b--r2-purple)](https://github.com/AMC-official/tosh3/releases)
[![Made with](https://img.shields.io/badge/made%20with-TypeScript%20%2B%20React-blue)](https://www.typescriptlang.org/)
[![License](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)

> **v0.9.0b-r2 alpha** — **FreeBSD** builds now ship as a native amd64 tarball, built by CI and listed on the download page. Versions follow MAJOR.MINOR.PATCH: major for releases, minor for new features and big patches, patch (the shame number) for small fixes.
>
> **Alpha software.** Tosh3 is still early in development. It works, but parts are rough and some situations can
> still produce bugs — keep backups of anything you care about and expect things to change.

**Try it in your browser:** https://amc-official.github.io/tosh3/

Tosh3 is a text-to-Scratch IDE: you write Scratch programs as text, and Tosh3 compiles them into a real
`.sb3` project and runs it on the Scratch VM in a sandboxed stage.

- **Text language** — Scratch blocks written as words (`when flag clicked`, `move 10 steps`, `repeat 10 … end`),
  parsed with a Nearley grammar and highlighted semantically from the same grammar.
- **Real Scratch output** — the compiler builds a valid `.sb3` you can download and open in Scratch.
- **Live stage** — edits to sprite properties (position, size, direction, visibility, name) are patched into the
  running VM without reloading the project; structural changes (sprites, costumes) reload it.
- **Paint editors** — vector and bitmap costume editors with a hand tool, pinch-zoom and two-finger pan.
- **New project** — **New** in the toolbar starts over and replaces the autosave, so a reload opens the fresh
  project instead of the old one. It only throws work away without asking when the project is still untouched or a
  copy is already saved in **My projects**; otherwise it warns first and points at Save.
- **Asset library** — official Scratch sprites, costumes, backdrops and sounds, fetched from Scratch's CDN with the
  trademarked sprites filtered out. Opening it from the costume editor follows the selected target: the sprite's
  costumes for a sprite, backdrops only for the stage.
- **Engine console** — script events, live state changes, `say`/`think` output, warnings and errors, with filters.
- **Help** — `?` in the toolbar: About, a quick guide, and a searchable reference of every block the grammar accepts.

## Requirements

- Node.js 18 or newer (npm 9+).
- A WebGL-capable browser for the stage.
- No API keys, accounts or environment variables.

## Install

```bash
npm install
```

`postinstall` runs `scripts/copy-scratch-assets.mjs`, which copies the Scratch VM/render/storage/SVG bundles into
`public/vendor/` and the storage worker chunks into `public/chunks/`. These files are already present in this
archive; the script keeps them in sync after dependency changes.

## Develop

```bash
npm run dev
```

This regenerates the parser (`npm run grammar`) and starts Vite on **http://localhost:3000**. The dev server binds
to `0.0.0.0`, so it is also reachable from a phone on the same network (use your computer's LAN address, e.g.
`http://192.168.1.20:3000`).

## Build

```bash
npm run build   # grammar + tsc --noEmit + vite build -> dist/
npm run preview # serve the built dist/
```

`dist/` is static output; serve it from any web server (it expects to live at the site root).

## Test

```bash
npm test
```

`npm test` bundles the TypeScript tests in `test/` with esbuild (already a dev dependency) and runs them on
Node's own test runner, so there is nothing extra to install. Each fixture in `test/fixtures/` is compiled to
Scratch 3 blocks, decompiled back to Tosh, encoded to text, parsed and compiled again; the two block trees must
be identical, and neither the decompiler nor the encoder may report a dropped block or statement. The fixtures
also have to cover every block the compiler can emit: add a block to `src/compiler/blocks.ts` without a fixture
and the suite names it. Fixtures start with a `// scope: vars | lists` comment that declares the names their
code uses. CI runs the same command on every push to `main` and every pull request (`.github/workflows/test.yml`).

## Desktop and Android

A Tauri 2 shell in `src-tauri/` wraps the same frontend for desktop (Windows,
macOS, Linux and FreeBSD) and for Android (experimental). It is not part of the
web build or of the release workflow.

```bash
npx @tauri-apps/cli@2 dev      # desktop dev window
npx @tauri-apps/cli@2 build    # desktop binary + installers
npx @tauri-apps/cli@2 android build --apk --target aarch64
```

Per-platform prerequisites, the FreeBSD build and the Android SDK/NDK setup are
in [src-tauri/README.md](src-tauri/README.md). CI builds only the Android APK
(`.github/workflows/android.yml`).

Other scripts:

| Script | What it does |
| --- | --- |
| `npm run grammar` | Rebuilds `src/lang/tosh.js` from `src/lang/tosh.ne`. |
| `npm run postinstall` | Re-copies the Scratch bundles into `public/`. |
| `npm test` | Runs the compiler round-trip suite in `test/`. |
| `sh scripts/release-freebsd.sh` | Builds and packs `release/tosh3-freebsd-amd64.tar.gz` on FreeBSD amd64. |

## Using the IDE

- **Toolbar** — start a new project, open a Scratch project (`.sb3`; `.sb2`/`.sb` are converted by the VM
  first), save as `.sb3`, open **My projects**, the backpack and the asset library, toggle dark mode, load an
  example into the current sprite, undo/redo, and open Help.
- **Left panel** — global/local variable and list names, and the sprite's custom-block signatures.
- **Editor tabs** — Code, Sprite editor (costumes) and Sounds, per sprite or the stage.
- **Right panel** — stage with flag/pause/stop, sprite properties, the engine console and the sprite list.
- **Blocks are lines** — hats start a script, `end` closes it, indentation is cosmetic. `define wiggle (steps) … end`
  declares a custom block; call it with `wiggle 10`.

## Mobile

The layout switches to a single-pane app under 1024px wide:

- **Bottom bar** — Code / Stage / Variables. Stage and Variables open as full-screen sheets; the bar stays above
  them, so you can switch panes without closing anything.
- **Stage sheet** — the stage, sprite properties (including the 180° turn and mirror buttons), the console and the
  sprite list. The stage scales to the available width.
- **Sprite editor** — two sections: **Costumes** (a grid to add, select, reorder, duplicate, delete) and
  **Edit costume** (the paint editor with the full height). Tap a costume to edit it; use the section buttons to go
  back to the grid. On the stage the same tab is **Backdrops**, and its library lists backdrops only.
- **Keyboard** — the app follows the visual viewport, so the line you are typing on stays visible above the
  on-screen keyboard. Syntax errors appear in the red status bar directly above the bottom bar.

### Testing games

- **Fullscreen** — the corner button makes the stage fill the screen; press it again (or Escape) to come back.
- **On-screen keys** — the keyboard button opens a draggable pad of inputs: `W A S D`, arrows, `Space`, `Enter`.
  Pick a layout with **Grid**, **D-pad**, **Row** or **Sym** (punctuation and digits), and press the gear to edit: tap
  a key to change its label or the key it sends (remap `W` to `z`, say). Scratch only reacts to single characters,
  `Space`, `Enter` and the arrows — Shift, Tab and Escape never reach a project, so the editor refuses them. The
  layout and your remaps are remembered.
  Drag the corner grip to resize the pad, and tap the percentage in its title bar to cycle it from solid to fully
  transparent (reopen it from the stage toolbar if you hide it completely).
- **Joystick** — the gamepad button opens a draggable thumbstick that sends arrow keys while you hold it, diagonals
  included.

### Paint canvas gestures

- **Pinch** with two fingers to zoom, anchored between your fingers (25–200% bitmap, 50–400% vector).
- **Two-finger drag** to pan without changing zoom.
- **Hand tool** (hand icon in the tool row) to grab and drag the canvas with one finger, a mouse or a pen.
- **`−` / `+` buttons** in the bottom-right zoom around the centre of the visible area.

## Screenshots

### Desktop (1440 × 900)

| | |
| --- | --- |
| ![Code editor beside the variables panel and the live stage](docs/assets/tosh3-desktop-editor.png?v=0.6.3) | ![The variables panel with a value pinned onto the stage](docs/assets/tosh3-desktop-variables.png?v=0.6.3) |
| ![The vector costume editor beside the costume list](docs/assets/tosh3-desktop-costume-editor.png?v=0.6.3) | ![The fullscreen stage with a monitor](docs/assets/tosh3-desktop-stage.png?v=0.6.3) |

### Mobile (390 × 844)

| | |
| --- | --- |
| ![Code view with the bottom navigation bar](docs/assets/tosh3-mobile-editor.png?v=0.6.3) | ![The paint editor at full height](docs/assets/tosh3-mobile-costume-editor.png?v=0.6.3) |
| ![The stage sheet with sprite properties and the console](docs/assets/tosh3-mobile-stage.png?v=0.6.3) | ![The variables sheet](docs/assets/tosh3-mobile-variables.png?v=0.6.3) |

## Project layout

```
index.html                 app entry
src/
  App.tsx                  layout, project state, mobile shell
  components/              editor, stage player, sprite panel, paint editors, help
  compiler/                Tosh AST -> sb3
  editor/                  CodeMirror setup, syntax highlight, gestures hook
  lang/                    grammar, lexer, parser, formatting, block metadata
  project/                 project model, asset handling, .sb3 import/export
public/
  sandbox/                 stage iframe (scratch-vm + scratch-render)
  vendor/                  Scratch bundles copied from node_modules
  chunks/                  scratch-storage worker chunks
scripts/
  copy-scratch-assets.mjs  copies the Scratch bundles into public/
  test.mjs                 bundles test/*.test.ts with esbuild, runs node --test
test/
  roundtrip.test.ts        the Tosh -> sb3 -> Tosh round trip and block coverage
  fixtures/                one .tosh file per area, each with its scope line
```

## Credits and lineage

Tosh3 is based on the original **Tosh2** text-to-Scratch project — the idea of writing Scratch scripts as plain
words and compiling them to a real project. This version was rebuilt from scratch and deliberately drops the
outdated dependencies the original carried, such as **Phosphorus**: the stage runs on the official
`scratch-vm` + `scratch-render` stack, with CodeMirror, Nearley and Moo for the editor and parser.

It is a work in progress, so treat it as alpha: see the warning at the top.

## License

Tosh3 is released under the **GNU Affero General Public License v3.0** (AGPL-3.0-only). The full text is in
[LICENSE](LICENSE).

You may use, study, change and share Tosh3. If you distribute a modified version, or run one on a server for
others to use, the AGPL requires you to offer the complete corresponding source under the same license and to
keep the copyright and license notices in place. It comes with no warranty.

## Notes and known issues

- The Scratch audio bundle is not built in this environment, so `public/vendor/scratch-audio.js` may be missing and
  the stage logs a harmless 404 for it; Tosh3 falls back to a built-in audio engine.
- The stage runs in a sandboxed iframe that gets `allow-scripts` and nothing else. That frame has an opaque
  origin, so its requests carry no cookies: behind a sign-in proxy (such as a preview URL) the vendor bundles
  answer 403. When the frame reports that it could not load a script, the app fetches the bundles itself, with
  its own credentials, and hands them to the frame, which runs them in order — the sandbox stays strict. If it
  still misses its startup watchdog it reloads once (visible as an info line in the console); it never falls
  back to `allow-same-origin` on its own, because that would give a project the app's own origin. As a last
  resort the stage error offers a **Try a relaxed sandbox** button — an explicit, logged opt-in. Messages
  between the app and the stage are origin-checked, size-checked and rate limited.
- `dist/` is a snapshot of the last verified build — run `npm run build` after changing source.
- the compiler works sound and clear, it can perfectly compile tosh3 code into sb3, but be cautious with the decompiler, since it's reverse engineered/rewritten to gain full copyright for the AGPL license, it may not play imported projects from scratch very nicely, or won't run at all.
