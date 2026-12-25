# HX Edit Unbound

**A standalone Workbench editor for the Line 6 Helix Floor, built with Electron and a local Python backend.**

<p align="center">
  <img src="docs/screenshots/hx-edit-unbound-icon.png" alt="HX Edit Unbound icon" width="96">
</p>

HX Edit Unbound edits the preset that is on a Helix Floor over USB, without starting, patching or injecting into
Line 6 HX Edit. It provides a signal-chain editor, block picker, parameter controls, snapshots, routing changes,
undo/redo, Focus view, a DSP display and a built-in tuner. With no unit available it opens a clearly labelled,
in-memory demo.

The app is one Electron frontend and one Python backend on both Windows and macOS. Packaged builds carry their own
Python runtime, so installing the app does not require Python or Node.js. The optional TONE3000 selection opens its
page in the system browser. HX Edit 3.82 is still needed as the source of Line 6's local model catalog.

> **Unofficial and experimental.** HX Edit Unbound is not affiliated with, endorsed by, or supported by Line 6 or
> Yamaha Guitar Group. Installing modified firmware is at your own risk and may void your warranty. No firmware,
> installers, or personal API keys are distributed in this repository.

## What the current build does

- **Live Workbench over USB** — with a Helix Floor connected and HX Edit closed, opens the preset on the unit and
  edits its edit buffer: block parameters, bypass, mono/stereo versions, models, add/remove/move, tempo, snapshots,
  routing, setlist browsing, preset loading and undo/redo. The **Presets view's Save** is a separately confirmed flash write. A
  five-second check follows preset switches and knob moves made on the Floor itself.
- **Offline demo** — with no unit, or while HX Edit holds the USB interface, opens an in-memory preset and states why
  in the banner. The demo also carries a temporary NAM capture library, NAM import and Helix/preset-JSON file tools.
- **NAM library and the 128 User IR slots** — the live session reads the Floor's slot list and content ids, uploads,
  previews in slot 128, clears, and verifies slots; the NAM library on this PC is persistent. Capture and version
  actions work from the library's Library and Floor slots pages.
- **Controller and footswitch assignments** — reads and edits a block's controllers, travel, MIDI CC, bypass
  footswitch, label, colour and momentary setting from the unit's assignment tables.
- **Levels** — scans the loaded setlist's presets and snapshots through USB audio, applies output-Level trims with
  Undo. Live only; a scan puts the preset's routing back afterwards.
- **Optimization and A/B** — makes Pedal, Light 16 and Light 14 versions behind the one-time training-tools download
  and plays a loudness-matched original/version pair on the PC.
- **TONE3000** — opens TONE3000's own choose-tone page in the system browser, then downloads the first compatible A2
  model into the NAM library.
- **Preset name and session files** — after a live Save, the stored preset can be renamed from the top bar; the
  top-bar Save shortcut exports the live preset (with its edit-buffer blob) as preset JSON and that export can be
  loaded back into the live edit buffer. Demo-format preset JSON also loads live (for the model kinds the live
  session can place).
- **Helix `.hlx` files** — File → Export Helix File writes a real HX Edit `.hlx` preset document from the live
  preset. Importing a `.hlx` clears the old blocks and applies the file as model, parameter and bypass edits through
  the unit's own editing commands; it verifies the read-back and restores the previous edit buffer if a step is
  refused. A paired cab starts from its default settings, and parameter values the catalog cannot name stay at the
  unit's defaults; the import notice reports both limits. The live preset's snapshot values, endpoints and
  assignments are kept, so old snapshot and controller recordings can still affect the new blocks; review them
  before saving. This uses the bundled `hxconv` helper and hx-catalog. `.hls` and `.hlb` containers remain
  offline-demo commands.
- **Floor look and Art packs** — look choices persist on this PC and Save for the Floor writes `floor-send.json`.
  Art-pack downloads and Send/Apply use the bundled HX Unbound Floor tools (the `backend/lib/hx-unbound-floor`
  submodule) and the firmware's developer file; when either is missing the page reports exactly what is missing.
- **Workbench editing** — three layouts (**Workbench**, **Classic+**, **Rig on stage**), the block picker, block
  controls, snapshots, tempo, routing, undo/redo and a DSP display.
- **Focus view** — a larger view of the selected block in the same session, with an **Editor** button back.
- **Tuner** — listens to a microphone or a PC-visible Helix USB audio input and shows note and cents.
- **TONE3000 Publishable Key** — saved or removed from the Workbench menu; it is the OAuth client id for the TONE3000
  selection flow. A saved key is never shown again.

### Current limits

Still not wired into the live session: importing or exporting Helix `.hls`/`.hlb` containers. Live JSON
export/import (both live and demo formats), `.hlx` export/import, preset rename and setlist browsing/loading work.
Floor Art packs use the bundled HX Unbound Floor tools and still need the firmware developer file. The TONE3000 flow uses
TONE3000's page in the system browser rather than an embedded catalogue or audition. The offline demo keeps its
in-memory library and preset; it does not run the live IR slot scan, Levels or the optimizer/training jobs (a
TONE3000 selection is mirrored into the demo library). The live session's add/replace supports amp, preamp, delay and
reverb model kinds; other block kinds already in the preset can still be edited, moved or removed.

See the [user manual](docs/guide/manual-en.html#limitations) for the full list and the
[live workflow](docs/FLOOR-WORKFLOW.md#what-the-live-session-still-does-not-do) for exactly what the USB session does.
These limits are documented as current behaviour, not planned features.

## Requirements

| Requirement | Needed for |
|---|---|
| **Node.js 22 or newer** and **npm** | Installing dependencies and running/building the app |
| **Python 3.10 or newer** | The development backend; not needed by a packaged app |
| **HX Edit 3.82** | Its local model catalog and (for live USB) its platform library/driver |
| **uv** | Building the packaged app and its bundled Python runtime |
| **Xcode command line tools** | Building on macOS (for ad-hoc signing) |
| **Windows x64** | Building the Windows installer |
| **Helix Floor** with HX Unbound Floor firmware | Live editing and NAM blocks; optional for the demo |

HX Edit 3.82 is a data dependency: HX Edit Unbound reads its catalog but does not start HX Edit. If the catalog is in
a non-standard location, the app asks for it once and remembers the answer. Close HX Edit while using the live USB
Workbench, because it holds the same USB interface. The exact remaining files are listed in
[HX Edit dependencies](docs/DEPENDENCY.MD).

## Install dependencies

From the repository root:

```bash
npm install
```

This installs both halves:

- the Electron frontend's npm dependencies into `frontend/node_modules/`;
- the backend's development dependencies from `backend/requirements-dev.txt` into the project `.venv/`.

The root `postinstall` runs [`scripts/setup-dependencies.mjs`](scripts/setup-dependencies.mjs) and creates `.venv`
with the available `python3`/`python`. To rerun it explicitly:

```bash
npm run setup
```

To install only one side:

```bash
npm run install:frontend
npm run install:backend
```

The first install needs network access. `frontend/node_modules/`, `.venv/` and the generated backend bundle are
development artefacts and are not committed.

## Run the project

```bash
npm start
```

The app uses the backend sources in `backend/src`. The renderer is React 19: its source is in `frontend/src/renderer/`
and Vite builds it into `frontend/build/renderer/`; `npm start` and the desktop build scripts build it first. Electron
serves that built renderer on its `hxapp://app/` protocol and forwards its API calls to the Python backend. It looks
for a Python with `msgpack` and `Pillow`, preferring the project `.venv` created by `npm install`.

Electron's own code is split by process: `frontend/src/main/` (main process entry, with IPC handlers in `ipc/` and
services in `services/`), `frontend/src/preload/` (preloads and
their page host), `frontend/src/renderer/` (the pages and their assets) and `frontend/src/shared/` (the IPC contract
both sides import). The app icons live in `frontend/resources/`; `frontend/package.json` starts
`src/main/main.js`.

- With **no Helix** connected, the app opens its in-memory demo preset.
- With a **Helix Floor on USB**, close HX Edit first, then start the app. The banner should name the unit and the
  loaded preset; ordinary edits go to the edit buffer, and the Presets view's save is a separate confirmed flash
  write. In this build the top-bar **Save** button and Ctrl/⌘+S are wired to preset-JSON export instead.
- With **HX Edit running**, the app falls back to the demo and explains why in its banner.
- If the HX Edit 3.82 catalog is not found automatically, point the app at its `res` folder when prompted. You can
  also set `HX_EDIT_UNBOUND_RESOURCES` to that folder.

The live link on macOS uses HX Edit's own `libusb-1.0.0.dylib`; on Windows it uses the bundled `pyusb` and
`libusb-package` DLL. HX Edit Unbound recognises Helix Floor and Helix LT USB product IDs, but the validated pairing
is a Floor with HX Unbound Floor firmware.

Tests:

```bash
npm test                                # frontend node --test (66 tests)
.venv/bin/python -m pytest -q           # backend pytest (522 passed, 23 skipped at this checkout)
```

On Windows the interpreter is `.venv\Scripts\python.exe`.

## Build the desktop app with npm

Both build commands bundle the Python backend, its dependencies and a standalone Python runtime. The result does not
need Python or Node.js on the player's machine. Building the native `.hlx` converter needs Rust/cargo on the build
machine (`bundle-backend.py` runs `scripts/build-hxconv.py`); a checkout can run that script once to put `hxconv`
under `backend/bin/`.

### macOS

Requires macOS 11 or newer, Node.js 22+, npm, `uv`, the Xcode command line tools, and network access on the first
build.

```bash
npm install
npm run dist:mac
```

This produces `frontend/dist/HX-Edit-Unbound-<version>-mac-<arch>.dmg`, with the `.app` under
`frontend/dist/mac-<arch>/`. The host architecture is built by default; choose one explicitly with:

```bash
HX_UNBOUND_ARCH=x64 npm run dist:mac
```

Without a Developer ID, the Mac app is ad-hoc signed. The first launch may require **Right-click → Open**.

### Windows

Requires Windows x64, Node.js 22+, npm, `uv`, and Python 3.10+ (which runs the bundler).

```powershell
npm install
npm run dist:win
```

This produces `frontend\dist\HX-Edit-Unbound-<version>-win-x64.exe` (an NSIS installer). The Windows build is x64
only.

### Bundling options

The build scripts pass extra arguments through to `scripts/bundle-backend.py`. For example, to bundle the app files
without downloading a Python runtime:

```bash
npm run dist:mac -- --skip-runtime
npm run dist:win -- --skip-runtime
```

Rebuilding starts by deleting managed files under `frontend/build/backend`, so `--skip-runtime` also removes a runtime
left by an earlier build. `npm run bundle:backend` bundles without running electron-builder.

See [frontend/README.md](frontend/README.md) for checkout layout, build details and environment variables.

## Project layout

| Path | What it contains |
|---|---|
| [`frontend/`](frontend/) | The Electron app: main process, preload/bridge, menus, app protocol and API proxy, the React 19 renderer sources, and Node tests |
| [`backend/`](backend/) | The Python backend: catalog, demo and live sessions, USB/editor protocol, HTTP API, NAM tools and the pytest suite |
| [`scripts/`](scripts/) | Root setup and build tooling: `setup-dependencies.mjs`, `bundle-backend.py`, macOS/Windows packagers, `after-pack.js` |
| [`package.json`](package.json), [`electron-builder.config.cjs`](electron-builder.config.cjs) | Root npm commands, build metadata and electron-builder settings |
| [`docs/`](docs/) | Player guides, manuals (HTML/PDF), live-Floor docs, change history, product notes and an archive of older screenshots |
| [`.github/workflows/`](.github/workflows/) | Reusable macOS and Windows build workflows, tests and tagged release publishing |

`frontend/build/backend/` and `frontend/build/renderer/` are generated and gitignored. The NAM converter files are in `backend/lib/nam/`; the HX Unbound
Floor tool is the `backend/lib/hx-unbound-floor/` git submodule (fetch it with `git submodule update --init --recursive`
or `npm run setup`).

## Documentation

- [Documentation index](docs/README.md) — every guide in one place.
- [Manual — English](docs/guide/manual-en.html) · [PDF](docs/guide/HX-Edit-Unbound-Manual-EN.pdf) ·
  [Manuel — français](docs/guide/manual-fr.html) · [PDF](docs/guide/HX-Edit-Unbound-Manual-FR.pdf)
- [macOS guide](docs/README-MACOS.md) and [Windows guide](docs/README-WINDOWS.md).
- [Floor setup](docs/FLOOR-SETUP.md) and [live Workbench workflow](docs/FLOOR-WORKFLOW.md).
- [Changes](docs/CHANGES.md), [product vision](docs/PRODUCT-VISION.md) and
  [optimization and A/B](docs/OPTIMIZE-AB.md).
- [Frontend guide](frontend/README.md), [upstream lineage](docs/README_UPSTREAM.md) and
  [French runtime notes](docs/NOTES-portable-runtime-fr.md).
- [AGENTS.md](AGENTS.md) — repository conventions for contributors and coding agents.

## Credits and legal notices

HX Edit Unbound builds on the work of:

- [HX Edit Unbound](https://github.com/Suddl3/hx-edit-unbound) and
  [HX Unbound Floor](https://github.com/Suddl3/hx-unbound-floor) by Suddl3 and the HX Unbound community;
- [hx-stomp-nam-lite](https://github.com/nocaseguy/hx-stomp-nam-lite) by nocaseguy;
- the converter/port by [Andrei Eronin](https://github.com/andreidevs) and the
  [helix-lt-nam](https://github.com/andreidevs/helix-lt-nam) work;
- [Neural Amp Modeler](https://github.com/sdatkinson/neural-amp-modeler) by Steven Atkinson.
- [TonePush](https://github.com/crmne/tonepush) — community notes on the Helix USB User IR and assignment opcodes.

**Line 6**, **Helix**, and **HX Edit** are trademarks of Yamaha Guitar Group. No proprietary Line 6 installers,
firmware files, or personal API keys are distributed in this repository.
