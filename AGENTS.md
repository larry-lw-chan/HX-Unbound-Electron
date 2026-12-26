# AGENTS.md

HX Edit Unbound: the standalone **Workbench** desktop editor for the Line 6 Helix Floor, with the NAM library,
Focus view, DSP meter, Tuner and the other Workbench companions. One **Electron app** at the repository root (`src/`, `resources/`, `test/`) and one
**Python backend** (`lib/legacy/`) for Windows and macOS, built over Line 6's HX Edit 3.82 catalog and a Helix Floor
running [HX Unbound Floor](https://github.com/Suddl3/hx-unbound-floor) firmware.
The old macOS and Windows script launchers and the native HX Edit integrations are gone — Electron is the app on both
(the `.dmg` from `scripts/build-macos.sh`, the NSIS installer from `scripts/build-windows.py`).
HX Edit 3.82 is now only a source of its local catalog files; the app does not start or inject into it.
Player-facing docs live in `docs/`: start at `docs/README.md`; the manuals are `docs/guide/manual-en.html` and
`manual-fr.html` with generated PDFs. The docs describe the current Electron build; do not restore instructions for
the retired HX Edit-injection scripts or describe unwired backend tools as available.
The Floor is optional to work here: the in-memory demo and the test suite run without any hardware.

# Code Readability & Structure Standards
- Keep functions under 35 lines; extract helper functions with clear verb-noun names.
- Use guard clauses and early returns; never nest conditionals deeper than 2 levels.
- Prefer flat, procedural modules over deep inheritance or premature abstractions.
- Write self-documenting code: remove comments that describe *what* the code does; only comment *why* a non-obvious decision was made.
- Always run the project's linter/formatter after editing files and resolve all complexity warnings before finishing.

## Layout
| Path | What it is |
|---|---|
| repository root | the Electron app, split by process: `src/main/`, `src/preload/`, `src/renderer/` and `src/shared/`, plus `resources/` (app icons), `test/` (node tests), `vite.config.mjs`, `package.json` and `package-lock.json`. Its npm packages install into `node_modules/`; the Python backend, docs and build tooling sit beside it. |
| `src/main/` | the Electron main process: `main.js` (lifecycle, window, backend startup, menus, TONE3000 key window) and `menu.js` at the root; `ipc/index.js` (sender-checked channel handlers and workbench window messages); `services/` (`app-protocol.js`, `backend.js`, `desktop-log.js`, `library.js`, `live.js`, `paths.js`); `workers/` is reserved for Node `worker_threads` and currently has no runtime worker |
| `src/preload/` | the preload scripts: `preload.js` exposes the page host as `window.hxWebview`, `key-preload.js` exposes the key window's four calls as `window.hxToneKey`, and `bridge.js` is the page's HTTP/IPC host shared by the Workbench window |
| `src/shared/` | `ipc.js` declares the IPC channel names (`hx:messages`, `hx:choose`, `hx:key-*`, …) used by both main and the preload scripts |
| `resources/` | the app icons (`icon.png`, `icon.ico`; macOS generates `icon.icns` from `icon.png`); electron-builder uses this as its build-resources folder |
| `scripts/` | root build/setup tooling: `setup-dependencies.mjs` (one-command dependency setup), `bundle-backend.py`, `build-macos.sh`, `build-windows.py`, `after-pack.js`. |
| `package.json`, `electron-builder.config.cjs` | root npm scripts, Electron dependencies and electron-builder build settings. The Vite `build` script and the Electron `start`/`devtools`/`test` scripts live here: `start` builds the renderer before launching. The packaged app carries `build/renderer` as `Resources/renderer`. |
| `src/renderer/` | the React 19 renderer source: `workbench.html`/`focus_view.html` name their page in `body[data-page]` and mount the shared `app.jsx`; `workbench/WorkbenchPage.jsx` and `focus/FocusPage.jsx` use reducer contexts (`FocusContext.jsx`, `WorkbenchContext.jsx`) and the component folders under `workbench/` and `focus/`. Shared host, formatting/control and banner components live under `shared/`; Focus and the Workbench are fully React-driven. `workbench/WorkbenchContext.jsx` owns the provider-scoped server snapshot and starts the Workbench engine (`workbench/engine.js`), which reads that snapshot and publishes view models into the context; components render and command those models directly. Pure Workbench layout rules live in grouped ES modules under `workbench/logic/`. Art packs wording, view models and legacy builders live untouched under `floor_packs/` and are composed by Python for the library page's inline script; React uses `shared/components/FloorPacks/` wrappers. CSS lives in separate `*.css` files. `images/`, `real_names.csv` and `library_card.html` stay source assets Python reads through `ui_assets.UI` (the app passes its unpacked renderer path in `HX_EDIT_UNBOUND_RENDERER`). Vite builds the pages to `build/renderer/`. Pages load `/api/boot.js` and the module entry only; there are no classic helper scripts. Old HX Edit-injected views (`tone_card.html`, `tone_side.html`, `focus_view.js`, `nam_view.js`, `tone_view.js`, `target_binding.js`, …) stay in `src/renderer/legacy/`; the app does not load them and Electron packaging excludes that folder. |
| `lib/legacy/src/` | the Python backend only: every `.py`/`.pyw` module (`workbench_demo.py` is the CLI and compatibility re-exports; `session_base.py` holds the state/request plumbing shared by `demo_session.DemoSession` and `floor_live.LiveSession`, `http_server.py` the HTTP API and HX Edit/art asset server; `floor_*.py`, `nam_*.py`, …). It does not serve the renderer's HTML, scripts or styles. |
| `lib/legacy/tests/` | the one pytest suite (545 tests collected; 522 pass, 23 skip on this Mac, plus 50 subtests) + node probes (`*_probe.cjs`), so Node must be on PATH (pytest is configured in the root `pyproject.toml`). `conftest.py` isolates every run from the player's data. |
| `lib/legacy/requirements-dev.txt`, `lib/legacy/requirements-train.txt` | the dev packages (`msgpack`, `numpy`, `sounddevice`, `soundfile`, `pytest`, `pillow`, `pyusb`, `libusb-package`) and the NAM training tools. |
| `docs/` | the player docs: `README.md` (index), `README-MACOS.md`, `README-WINDOWS.md`, `CHANGES.md`, `DEPENDENCY.MD` (remaining HX Edit data), `FLOOR-SETUP.md`, `FLOOR-WORKFLOW.md`, `PRODUCT-VISION.md`, `OPTIMIZE-AB.md`, `README_UPSTREAM.md`, `NOTES-portable-runtime-fr.md`, `guide/` (the EN/FR manual HTML sources + generated PDFs) and `screenshots/` (an archive of 39 pictures from earlier builds plus the app icon; see its README). The old macOS-only manuals were folded into the two platform-neutral manuals. |
| `lib/` | `nam/` holds the 9 bundled NAM converter files (`nam2ir.py`, `hx_ctl.py`, `hx_dfu_reboot.py`, `nam_lite.py`, `nam_pack.py`, `sasm.py`, `ssim.py`, `recips_table.json`, `LICENSE`); `nam/helix-lt-nam-fit/` is a runtime clone, gitignored. `hx-unbound-floor/` is the pinned HX Unbound Floor git submodule (`helix-floor/floor/auto/floor_look.py`, the Art packs/Floor look tools); the bundle stages it at `lib/hx-unbound-floor/`. |
| `.github/workflows/` | `tests.yml` runs the Node and Python suites on pushes and pull requests; `build-macos.yml` and `build-windows.yml` are the manual/reusable desktop builds; `release.yml` runs on a `v*` tag, calls both and publishes the `.dmg` and `.exe` GitHub Release assets. |

**Packaging boundary.** Electron's app.asar carries `src/**`; `src/renderer/**` is unpacked to
`Resources/app.asar.unpacked/src/renderer` so the separate Python process can read its pictures and metadata, and the
Electron main process passes that path in `HX_EDIT_UNBOUND_RENDERER`. The Python backend is an extra resource at
`Contents/Resources/backend` on macOS and `resources\backend` on Windows (`src/`, `lib/`, runtime, optional art); it
has no renderer copy. In a checkout Python is in `lib/legacy/src` and its UI asset root is `src/renderer`,
which `ui_assets.UI` resolves (not `ROOT.parent`). The converter is `lib/nam/nam2ir.py` in a checkout; the bundle stages it
as `lib/nam/` beside `src/`, and the Floor tools as `lib/hx-unbound-floor/`. The renderer source stays unpacked for
Python's pictures; Electron's page protocol serves the Vite build instead (`build/renderer` in a checkout,
`Resources/renderer` in the packaged app). Keep those shapes when you package.

## How the app fits together

- Two pages speak the same protocol: `workbench.html` (the editor) and `focus_view.html` (Focus Mode / Focus view).
  The page posts `{name, value}` asks (`select`, `set`, `model`, `add`, `capture`, `snapshot`, `preset`, `undo`,
  `redo`, `menu`, `exit`, …) and receives `{type, …}` messages (`catalog`, `state`, `dsp`, `notice`, …).
- The pages, their JS and the pictures they show live in `src/renderer/` (not in `lib/legacy/src`). Python
  finds pictures and metadata through `ui_assets.UI` (checkout path, or the unpacked renderer path Electron passes in
  `HX_EDIT_UNBOUND_RENDERER`). A new GUI asset goes there; Electron serves it and Python can read it.
- The renderer source is React 19: the built `workbench.html` and `focus_view.html` load `/api/boot.js` and then the
  shared `app.jsx` Vite entry, which connects `useHostBridge`, mounts the page tree with `createRoot`, and lets the
  Focus/Workbench context register the receiver while the bridge queues boot messages. Run
  `npm run build:renderer` (or `npm start`, which builds first) after renderer changes.
  Electron's app protocol serves `/api/boot.js` from the boot config and proxies `/api/*` and `/assets/*` to Python;
  `DemoServer.boot_config()` is the source of the mode flags. The `main/services/app-protocol.js` reader rejects paths outside the
  renderer and applies the page CSP. The plain-browser host is gone. Legacy files in `src/renderer/legacy/` are not wired
  into the app and are excluded from Electron packaging.
- `workbench.py` and `focus_view.py` build the catalog, library, layout and view data. `workbench_demo.py` is the
  CLI/re-export entry point; `demo_session.py` owns the demo session, `http_server.py` the API and HX Edit/art asset
  server; `floor_live.py` owns the live USB session. `nam_catalog.py`, `floor_*.py` and `nam_*.py` are supporting
  modules.
- `workbench_demo.py` serves the JSON API and HX Edit/art assets over HTTP with an in-memory preset, no Floor and no
  HX Edit running. Electron serves `/` and `/focus` from the Vite build in `build/renderer/` and proxies `/api/*` and `/assets/*`
  to Python (`/api/boot`, `/api/config`, `/api/action`, `/api/preset`). The Electron app runs
  `workbench_demo.py --live`; its `src/preload/preload.js` + `src/preload/bridge.js` expose the only page host through `contextBridge` as
  `window.hxWebview`.
- **The live Workbench over USB** (`--live`): `floor_usb.py` speaks the unit's MessagePort streams and the editor
  service (0x14 load preset, 0x15 set / 0x16 get edit buffer, 0x17 current preset, 0x47 save preset, 0x4f the HX
  Unbound identify query, librarian 0x01 preset list) over interface 0 with pyusb (HX Edit's own
  `libusb-1.0.0.dylib` on macOS, `libusb-package`'s DLL on Windows); `helix_blob.py` is
  the "l6-helix" edit-buffer blob (two DSP grids of 20 entries, the `.models` sections, the snapshots); `floor_live.py`
  is `LiveSession` (a `SessionBase` sibling of `DemoSession`, not a demo subclass) that builds the page's state from
  the blob and writes the page's asks back
  (params, `@enabled`, models, add/remove/move, tempo, preset load, undo/redo, snapshots, the routing ends, and save
  after the page's confirmation — a flash write). A 5-second `/api/live` poll adopts unit-side changes (a preset
  switch, a knob move) and makes the page load the fresh state. The live tools are in `library_backend.py`
  (persistent NAM library, optimizer/A-B and TONE3000), `live_slots.py` (User IR slots, capture install/preview),
  `live_assign.py` (controller/footswitch assignments), `live_levels.py` (Levels) and `ir_wav.py` (WAV/sample
  conversion). `live_floor.py` wires the Floor look/Art packs state and actions to `floor_send.py`.
  `floor_usb.py` also speaks the User IR opcodes (list/read/upload/clear) and the stored-preset rename.
  Model ids are HX Edit's `res/Helix.sym` table (its position is the id) plus the NAM blocks the firmware
  declares in its 0x4f reply. **HX Edit holds the same USB interface**: with it running, `--live` falls back to the demo
  session and `/api/live` says why (the page's banner shows it).
- The app is a standalone Electron app: there is no native platform layer and no HX Edit launcher/injection. The old
  C#/ObjC/Frida helpers, `start-hx-edit-nam*`, and the native pane / TONE3000 browser drivers are
  gone. OS differences are limited to small capability branches (resource lookup, the libusb backend, data paths).
- In a checkout the Electron app runs `lib/legacy/src` live (`src/main/services/paths.js`); `build/backend` is
  gitignored build output from `scripts/bundle-backend.py`, only for the packaged app.

## Current Electron session boundary (document this honestly)

- `DemoSession` is the offline session. It edits an in-memory preset and owns the in-memory sample NAM/IR library, the
  Helix/preset-JSON file commands and the demo `assign` action. Those changes are not persisted. TONE3000 selection
  is wired and its download is mirrored into that in-memory library; the demo still does not run the live IR scanner,
  Levels or the optimizer/training jobs.
- `LiveSession` edits the unit's edit buffer and supports save-after-confirmation, snapshots, tempo, routing,
  undo/redo, the persistent NAM library, User IR list/read/upload/clear with content-id matching and slot-128
  preview, controller/footswitch assignments, Levels, optimization/version jobs, A/B Hear, the stored-preset rename
  after Save, preset-JSON export/re-import (the live export carries its edit-buffer blob) and Floor look/Art packs
  (the HX Unbound Floor tools are the `lib/hx-unbound-floor` submodule in a checkout and `lib/hx-unbound-floor`
  in the bundle; Send/Apply still need the firmware's `.live.json` developer file, and the page reports what is absent). It also browses setlists (state.setlists/looking) without loading, can load a preset from another setlist,
  imports demo-format preset JSON for placeable model kinds, and uses the pure-Python `hlx_convert.py` +
  `hlx_models.py` for `.hlx` export/import. Import clears the old blocks and applies an edit plan (model, typed
  parameter, bypass) through the unit's direct edit commands, verifies the read-back and rolls back on failure. A
  blob rebuilt from symbolic data is not accepted by the pedal; paired-cab settings and unnamed trailing values stay
  at the unit's defaults and are reported. The live preset's snapshot values, endpoints and assignments are still
  its own.
  Its model add/replace is still limited to
  amp/preamp/delay/reverb model kinds (`PLACEABLE_KEYS`).
- Still not wired in the live session: importing/exporting Helix `.hls`/`.hlb` containers (`.hlx` works). TONE3000
  browsing is the site's choose-tone page in the system browser, not an embedded catalogue or audio preview.
  `docs/README.md` has the public boundary.
- Library work and long jobs run on worker threads and queue messages through `SessionBase.push()`; the Workbench page
  polls `{name: "poll"}` every 500 ms. Keep any new background job's state JSON-serialisable (never put job objects in
  the session view) and use the same queue for progress.
- `DemoServer.boot_config()` reports the boot mode; `SessionBase.boot_messages()` currently sets
  `options.layout = "stage"`. The renderer's `layout` ask and a few other legacy page asks are not handled, so do not
  promise that a layout choice or other demo setting persists.
- `src/preload/preload.js` intercepts clicks on the top-bar `#save` button and runs the app's preset-JSON export;
  the menu's Ctrl/⌘+S is **Export Preset JSON** too. The backend's confirmed `save` ask (flash write) is reached from
  the **Save** control in the Presets view and **Save, then load**. Keep this distinction in the docs if you change it.

## Verified commands

From the repository root, `npm install` installs both halves' dependencies: the Electron app's npm packages into
`node_modules/` and `lib/legacy/requirements-dev.txt` into `.venv` (`scripts/setup-dependencies.mjs`;
`npm run setup` is the explicit alias). Python: `.venv/bin/python` has `msgpack`, `pillow`, `numpy`, `pytest` and
`pyusb` and `libusb-package` (all of `requirements-dev.txt` except the audio-only packages).

```bash
# one suite, no module-name clashes (pyproject.toml pins testpaths): 522 passed, 23 skipped on this Mac
.venv/bin/python -m pytest -q --tb=no
npm test                                   # node --test: 70 pass
npm run build                              # Vite: React 19 renderer -> build/renderer
.venv/bin/python lib/legacy/src/workbench_demo.py --port 8765    # Electron backend; prints the ready line, serves the API only
HX_EDIT_RES="/Applications/Line6/HX Edit.app/Contents/Resources" .venv/bin/python -m pytest \
    lib/legacy/tests/test_floor_capture_set_contract.py -q                    # the Floor-tool contract: needs HX Edit's res
```

The suite is green on this Mac (522 passed, 23 skipped at this checkout; with HX_EDIT_RES set, the 6 Floor-tool contract tests also pass: 528 passed, 17 skipped).

Building: `bash scripts/build-macos.sh` (dmg) and `python scripts/build-windows.py` (NSIS
installer, run on Windows) both bundle the Python runtime, and are what `.github/workflows/build-macos.yml` and
`.github/workflows/build-windows.yml` run (both reusable). `.github/workflows/release.yml` runs on a `v*` tag: it calls
both build workflows and publishes the installers on the GitHub Release. `bundle-backend.py` copies `lib/legacy/src`, the converter and
a uv Python runtime (macOS: bin/python3.13; Windows: python.exe), the Floor tool submodule and
the runtime packages (msgpack, Pillow, pyusb, numpy, sounddevice, soundfile, libusb-package on both platforms).
Rebuilding the Electron bundle starts by deleting managed files in `build/backend`
(`clean()` in `bundle-backend.py`), so `--skip-runtime` wipes a runtime earlier runs bundled.
The `.hlx` converter is pure Python in `lib/legacy/src/hlx_convert.py` and `hlx_models.py`; building needs no
Rust/cargo toolchain.

This Mac has real HX Edit 3.82 data at `/Applications/Line6/HX Edit.app/Contents/Resources`
(`HelixModelDefs.bin`, `HX_ModelCatalog.bin`, `HelixControls.json`) for checks against the real catalog. Those msgpack
files use NUL-terminated keys: `helix_catalog.load(..., clean_strings=True)` strips the trailing `\0`, while
`nam_catalog` reads raw `'\0'` keys.

## Contracts that bite

- **Most tests are source-text guards.** `lib/legacy/tests/test_workbench*.py`, `test_workbench_demo.py`,
  `test_target_binding.py`, `test_clear_protection.py` and friends assert exact snippets inside `workbench.html`,
  `workbench/engine.js`, the Focus/Workbench contexts/components, legacy files and the Python modules. Editing those
  files means updating the matching assertions in the same change. They are the specification of the page/CLI wiring,
  so read them before rewriting a block they cover.
- **Tests never touch the player's data.** `lib/legacy/tests/conftest.py` points `LOCALAPPDATA` at a temp dir and clears
  `HX_EDIT_NAM_*` before importing the app modules (they compute their paths at import time). Keep new tests inside
  that isolation; nothing may read or write the real `~/Library/Application Support/HX Edit NAM` or `%LOCALAPPDATA%`.
- **GUI assets live in `src/renderer/`.** Python reads pictures and metadata through
  `lib/legacy/src/ui_assets.py` (`ui_assets.UI`: the checkout path, or the unpacked renderer path Electron passes in
  `HX_EDIT_UNBOUND_RENDERER`). `ROOT`-relative folders inside `lib/legacy/src` are still looked up with `Path(__file__)`,
  so moving a Python module out of `src/` means fixing its asset lookups too.
- **No firmware, installers, keys or art in commits.** `*.dmg`, `*.pkg`, `*Setup*.zip`, `HX-Edit-Unbound-Setup*.exe`,
  `**/art/`, `**/settings.json`, `**/tone3000-publishable-key`, `node_modules/`, `build/backend/` are
  gitignored (see `.gitignore`); big installers go to GitHub Releases.
- `.gitattributes` keeps LF on `*.sh`/`*.command`/`*.yml` and CRLF on `*.bat`/`*.cmd`/`*.ps1`/`*.iss` — don't let an
  editor flip line endings on those.
- **Offline by default.** The Workbench, the demo and the test suite run with no network and no Floor; the network is
  only for optional downloads the app offers and build tooling. Keep it that way: the catalog comes from HX Edit's
  local `res` folder. `lib/hx-unbound-floor` is a git submodule: clone with `--recurse-submodules` or run
  `npm run setup` (which runs `git submodule update --init --recursive`); the macOS and Windows CI checkouts fetch it.
  `bundle-backend.py` fails if it is missing and copies it to `lib/hx-unbound-floor/`.

## Finishing a change

1. Put platform-neutral Python in `lib/legacy/src` (one copy, no per-system duplicates); Electron main-process IPC code in
   `src/main/ipc`, main services in `src/main/services`, preload code in `src/preload`, shared
   code in `src/shared`; React components,
   controllers and CSS in `src/renderer`; app icons in `resources`; the Vite build in
   `build/renderer`.
   Refresh the doc that names the behaviour (`README.md`, `docs/FRONTEND.md`, `docs/*.md`).
   The manuals are `docs/guide/manual-en.html` and `manual-fr.html`; the PDFs are generated from them (Chrome
   headless `--print-to-pdf` works), so update the HTML source and regenerate both PDFs.
2. Update the guard tests your edit broke, and add a test where the change is a behaviour (the demo/Electron tests
   are the cheap place to assert wiring; `lib/legacy/tests` is where the page and Floor contracts are pinned).
3. Run: `pytest`, `node --check` on the JS you touched, and
   `npm test` from the repository root when you touched `src/`, `test/`, `vite.config.mjs` or the root manifest. For a
   renderer change, start Electron and check both pages;
   the Python server alone no longer serves them.
4. Remove scratch files and `__pycache__`/`.pytest_cache` you created; review `git diff` (moved files show as renames
   when staged) — no stray leftovers, no new failures.
