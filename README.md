# HX Edit Unbound

**A standalone Workbench editor, NAM capture library, and live USB companion for the Line 6 Helix Floor.**

<p align="center">
  <img src="docs/screenshots/hx-edit-unbound-icon.png" alt="HX Edit Unbound icon" width="96">
</p>

HX Edit Unbound is an experimental desktop application for editing a Helix Floor without launching or injecting
into HX Edit. It combines a familiar signal-chain editor with a local NAM capture library, Focus view,
DSP meter, built-in tuner, and optional live USB editing for a Floor running
[HX Unbound Floor](https://github.com/Suddl3/hx-unbound-floor) firmware.

The app is one Electron frontend and one Python backend for both Windows and macOS. Packaged builds carry their own
Python runtime, so installing the app does not require Python, Node.js, or a browser.

> **Unofficial and experimental.** HX Edit Unbound is not affiliated with, endorsed by, or supported by Line 6 or
> Yamaha Guitar Group. Installing modified firmware is at your own risk and may void your warranty. No firmware,
> installers, or personal API keys are distributed in this repository.

## Intent and philosophy

HX Edit Unbound exists to make the Helix Floor workflow feel local, focused, and extensible. HX Edit already provides
the model catalog and a familiar editing model; this project keeps those strengths while building a standalone app
around a NAM-first workflow and the HX Unbound community's tools.

The project is guided by a few simple ideas:

- **Familiar editing, without the old delivery mechanism.** The signal path, block picker, parameter controls,
  snapshots, and layouts should feel recognisable to a Helix user. The app does not launch, inject into, or depend on
  a running HX Edit.
- **Local and offline first.** The Workbench, the demo session, and the tests run without a network or a Helix
  connected. HX Edit 3.82 supplies the local model catalog; network access is only needed for optional downloads and
  build tooling.
- **Hardware is optional, but live editing should be real.** With no Helix on USB, the app opens an in-memory demo
  preset. With a Floor on USB and HX Edit closed, it opens the unit's preset and edits the live edit buffer.
- **Device writes are explicit.** Ordinary edits go to the Floor's edit buffer. Saving a preset is a separate,
  confirmed flash write. The app reports when live USB is unavailable rather than silently pretending otherwise.
- **One codebase, both desktops.** Windows and macOS use the same Electron frontend and the same Python backend.
  Builds bundle the backend and a Python runtime into a self-contained installer.
- **A community companion.** HX Edit Unbound works alongside HX Unbound Floor, NAM, and community converters. It is
  meant to be understandable, testable, and open to useful ideas from those projects.

## What is included

- **Workbench editor** with multiple layouts, the full parameter list, block picker, snapshots, undo/redo, preset
  import/export, and undo history.
- **NAM capture library** with categories, search, local captures, provenance, and import/export tools.
- **Focus view**, a focused view of the current block.
- **DSP meter**, **built-in tuner**, and TONE3000 Publishable Key management.
- **Live USB Workbench** for a Helix Floor running HX Unbound Floor firmware, including live block editing, snapshot
  recalls, preset loading, and confirmed preset Save.
- **Offline demo mode** that needs no Helix and no HX Edit installation beyond the local catalog files.

## Requirements

| Requirement | Needed for |
|---|---|
| **Node.js 22 or newer** and **npm** | Installing frontend dependencies and running the app |
| **Python 3.10 or newer** | Installing and running the development backend |
| **HX Edit 3.82** | Its local model catalog files |
| **uv** | Building the packaged app and its bundled Python runtime |
| **Xcode command line tools** | Building on macOS (for ad-hoc signing) |
| **Windows x64** | Building the Windows installer |

HX Edit 3.82 is a data dependency: HX Edit Unbound reads its catalog but does not start HX Edit. If the catalog is in
a non-standard location, the app asks for it once and remembers the answer.

## Install dependencies

From the repository root, run:

```bash
npm install
```

This single command installs both halves of the project:

- the Electron frontend's npm dependencies into `frontend/node_modules/`;
- the backend's development dependencies from `backend/requirements-dev.txt` into the project `.venv/`.

The root `postinstall` runs [`scripts/setup-dependencies.mjs`](scripts/setup-dependencies.mjs) and creates `.venv`
with the available `python3`/`python`. You can rerun the setup explicitly with:

```bash
npm run setup
```

To install only one side:

```bash
npm run install:frontend
npm run install:backend
```

The first install needs network access. The generated `frontend/node_modules/` and `.venv/` are development
artefacts and are not committed.

## Run the project

Start the Electron app from the repository root:

```bash
npm start
```

The app uses the backend sources in `backend/src` and the renderer in `frontend/src/renderer`. Electron serves the
renderer on its `hxapp://app/` protocol and forwards its API calls to the Python backend. It looks for a Python with
`msgpack` and `Pillow`, preferring the project `.venv` created by `npm install`.

- With **no Helix** connected, the app opens its in-memory demo preset.
- With a **Helix Floor on USB**, close HX Edit first, then start the app. HX Edit holds the USB interface, so the app
  falls back to the demo and explains why in its banner while HX Edit is running.
- If the HX Edit 3.82 catalog is not found automatically, point the app at its `res` folder when prompted. You can
  also set `HX_EDIT_UNBOUND_RESOURCES` to that folder.

Run the frontend test suite from the root:

```bash
npm test
```

The Python suite is run with the project virtual environment:

```bash
.venv/bin/python -m pytest -q
```

On Windows the interpreter is `.venv\Scripts\python.exe`.

## Build the desktop app with npm

Both build commands bundle the Python backend, its dependencies, and a standalone Python runtime into the app. The
resulting installer does not need Python or Node.js on the player's machine.

### macOS

Requires macOS 11 or newer, Node.js 22+, npm, `uv`, the Xcode command line tools, and network access on the first
build.

```bash
npm install
npm run dist:mac
```

The build produces:

- `frontend/dist/HX-Edit-Unbound-<version>-mac-<arch>.dmg`
- the `.app` under `frontend/dist/mac-<arch>/`

The host architecture is built by default. To choose one explicitly:

```bash
HX_UNBOUND_ARCH=x64 npm run dist:mac
```

On a machine without a Developer ID, the Mac app is ad-hoc signed. The first launch may require **Right-click → Open**.

### Windows

Requires Windows x64, Node.js 22+, npm, `uv`, and Python 3.10+ (which runs the bundler).

```powershell
npm install
npm run dist:win
```

The build produces:

- `frontend\dist\HX-Edit-Unbound-<version>-win-x64.exe` (an NSIS installer)

The Windows build is x64 only.

### Bundling options

The build scripts pass extra arguments through to `scripts/bundle-backend.py`. For example, to bundle the app files
without downloading a Python runtime:

```bash
npm run dist:mac -- --skip-runtime
npm run dist:win -- --skip-runtime
```

To bundle only the backend, use `npm run bundle:backend` on macOS/Linux, or run
`python scripts\bundle-backend.py` directly on Windows.

See [frontend/README.md](frontend/README.md) for bundler details, `uv` requirements, and environment variables.

## Project layout

| Path | What it contains |
|---|---|
| [`frontend/`](frontend/) | The Electron app: main process, preload/bridge, menus, library, UI pages and assets, and its Node tests |
| [`backend/`](backend/) | The Python backend: editor, catalog, library, live USB session, NAM tools, and pytest suite |
| [`scripts/`](scripts/) | Root setup and build tooling: `setup-dependencies.mjs`, `bundle-backend.py`, macOS/Windows packagers |
| [`package.json`](package.json), [`electron-builder.config.cjs`](electron-builder.config.cjs) | Root npm commands, build metadata, and electron-builder settings |
| [`docs/`](docs/) | Platform guides, manuals, screenshots, change history, and product/workflow notes |
| [`.github/workflows/`](.github/workflows/) | Reusable macOS and Windows build workflows and tagged release publishing |

The generated backend bundle is written to the ignored `frontend/build/backend/` folder. Converter files live in
`backend/lib/`.

## Documentation

- [Frontend guide](frontend/README.md) — app architecture, checkout layout, build details, and environment variables.
- [macOS guide](docs/README-MACOS.md) and [Windows guide](docs/README-WINDOWS.md) — platform-specific usage notes.
- [Changes](docs/CHANGES.md) — recent behaviour and compatibility updates.
- [Floor workflow](docs/FLOOR-WORKFLOW.md) and [product vision](docs/PRODUCT-VISION.md) — the wider HX Unbound Floor
  project's workflow and direction.
- [EN manual](docs/guide/HX-Edit-Unbound-Manual-macOS-EN.pdf) and
  [FR manual](docs/guide/HX-Edit-Unbound-Manual-macOS-FR.pdf) — older script-based manuals kept for reference.

## Credits and legal notices

HX Edit Unbound builds on the work of:

- [HX Edit Unbound](https://github.com/Suddl3/hx-edit-unbound) and
  [HX Unbound Floor](https://github.com/Suddl3/hx-unbound-floor) by Suddl3 and the HX Unbound community;
- [hx-stomp-nam-lite](https://github.com/nocaseguy/hx-stomp-nam-lite) by nocaseguy;
- the converter/port by [Andrei Eronin](https://github.com/andreidevs) and the
  [helix-lt-nam](https://github.com/andreidevs/helix-lt-nam) work;
- [Neural Amp Modeler](https://github.com/sdatkinson/neural-amp-modeler) by Steven Atkinson.

**Line 6**, **Helix**, and **HX Edit** are trademarks of Yamaha Guitar Group. No proprietary Line 6 installers,
firmware files, or personal API keys are distributed in this repository.
