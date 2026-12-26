# HX Edit Unbound — desktop app (Electron)

The desktop app: the Workbench editor in its own window, its own menus and file dialogs, and the Python backend beside
it (`../lib/legacy`; one backend for Windows and macOS). The packaged app carries a Python runtime, so a player needs
nothing but the app and Line 6 HX Edit 3.82's catalog files. The same Electron app runs on both platforms.

The app starts its backend with `--live`. With HX Edit closed and a Helix Floor on USB, the Workbench shows the unit's
preset and writes edits to its edit buffer (`../lib/legacy/src/floor_live.py`, over `floor_usb.py` and `helix_blob.py`).
With HX Edit running (it holds the same USB interface) or no unit answering, the backend keeps the offline demo
session and the page's banner says why.

## Session boundary

The Electron app currently has two useful sessions and they do not offer the same commands:

| | Live USB (`LiveSession`) | Offline demo (`DemoSession`) |
|---|---|---|
| Edit the loaded preset (parameters, bypass, snapshots, tempo, routing, models, add/remove/move, undo/redo) | Yes, in the unit's edit buffer | Yes, in memory |
| Save to a stored preset | Yes, after confirmation (flash write) | No |
| Preset rename | After Save, the stored name is changed and read back | In memory |
| NAM capture library / User IR slots | Persistent library; list/read/upload/clear, content-id verification, slot-128 preview, versions | In-memory sample library; `.nam` import and conversion when possible; IR slots are simulated in memory |
| Controller/footswitch assignments | Read/edited from the unit's preset document and switch settings | Yes, in memory |
| Levels | Yes, when the unit and USB audio are present; scan, Apply and Undo | No |
| Optimization / version training and A/B Hear | Yes, after the training-tools download | No |
| TONE3000 selection | Site's choose-tone page in the system browser, then download to the library | Same; the result is mirrored into the demo library |
| `.hlx`/`.hls`/`.hlb` and preset JSON import/export | Preset JSON export/re-import (live export carries its edit-buffer blob), demo-format JSON import for placeable models, and `.hlx` export/import via the built-in Python converter (the import uses a verified edit plan; paired-cab settings and unnamed trailing values stay at defaults); `.hls`/`.hlb` remain offline-demo only | Yes, in memory/conservative |
| Setlists | Names browsed without loading; another setlist's preset can be loaded | Demo has one list |
| Floor look / Art packs | Look settings persist and Save writes `floor-send.json`; downloads and Send/Apply use the bundled HX Unbound Floor tools submodule and report missing requirements | No |

The live tools live in `../lib/legacy/src/library_backend.py`, `live_slots.py`, `live_assign.py`, `live_levels.py` and
`live_floor.py`.
Long jobs run on worker threads and queue messages through `SessionBase.push()`; the page polls `{name: "poll"}`
every 500 ms. See [../docs/FLOOR-WORKFLOW.md](../docs/FLOOR-WORKFLOW.md) and the
[manual](../docs/guide/manual-en.html) for the current boundaries.

One Electron-specific override matters to users: `src/preload/preload.js` intercepts clicks on the top-bar `#save` button in
the capture phase and invokes `hx:save-preset`, which exports preset JSON. That is also what the File menu's
Ctrl/⌘+S does. The backend's confirmed `save` ask (the live flash write) is reached from the **Save** control in the
**Presets** view and from **Save, then load**; do not document the top-bar button as a flash save.

## What is inside

The Electron source is organised by process: `src/main/` for the main process (`main.js` and `menu.js` at its root,
channel handlers in `ipc/`, process services in `services/`, and `workers/` reserved for future Node worker threads),
`src/preload/` for the preloads and their page-host bridge, `src/renderer/` for page code and assets, and
`src/shared/` for the IPC contract both sides import. `resources/` holds the app icons, `test/` the Node suite, and
`package.json`'s `main` points at `src/main/main.js`.

| Part | Where | What it does |
|---|---|---|
| Electron main process | `src/main/main.js` | App lifecycle, window, backend startup, menus and the TONE3000 key window |
| Main-process IPC | `src/main/ipc/index.js` | Sender-checked Workbench choose/export calls, TONE3000 key calls, and messages/page actions to the Workbench window |
| Main-process services | `src/main/services/` | App protocol, backend supervisor, library/files, TONE3000 key store, desktop log and path/runtime discovery |
| Main-process workers | `src/main/workers/` | Reserved for Node `worker_threads`; there is no main-process worker today (long jobs run in Python threads) |
| Renderer server and API proxy | `src/main/services/app-protocol.js` | Serves `hxapp://app/` from the Vite-built renderer (`build/renderer/` in a checkout, `Resources/renderer` packaged), the generated boot config, and proxies `/api/*` and `/assets/*` to Python |
| Preload | `src/preload/preload.js`, `src/preload/key-preload.js`, `src/preload/bridge.js` | The page's only host (`window.hxWebview` via `contextBridge`), the backend's HTTP API and the app dialogs; the key window's narrower `window.hxToneKey` host |
| Shared IPC contract | `src/shared/ipc.js` | Channel names used by both the main process and the preload scripts |
| Library and files | `src/main/services/library.js` | App dialogs and uploads/downloads: NAM captures and folders, pictures, preset JSON, HLX/HLS/HLB, capture export |
| Backend supervisor | `src/main/services/backend.js` | Starts `workbench_demo.py`, reads its ready line, stops it cleanly |
| Paths and runtimes | `src/main/services/paths.js` | Finds the backend, the Python runtime and HX Edit 3.82's `res` folder (checkout and packaged) |
| TONE3000 key | `src/main/services/live.js` | The saved TONE3000 Publishable Key file |
| Desktop log | `src/main/services/desktop-log.js` | Writes `logs/desktop.log`, then mirrors to the terminal only as a best-effort extra |
| Live Workbench over USB | `../lib/legacy/src/floor_live.py` | The Helix's own preset in the editor (HX Edit must be closed) |
| React renderer | `src/renderer/` | React 19 component trees in `workbench/` and `focus/`, their contexts, hooks, shared controls/host bridge and CSS files, source HTML entries and `images/`; Vite builds the first two to `build/renderer/`. Python reads pictures/metadata through `../lib/legacy/src/ui_assets.py` |
| Menus | `src/main/menu.js` | File (library files, preset JSON, Helix .hlx export, Reload From Helix Floor), Edit, Workbench (Tuner, TONE3000 key, demo preset), View, Window, Help |
| TONE3000 key window | `src/renderer/key.html`, `src/preload/key-preload.js` | Save or remove the Publishable Key; a saved key is never shown again |
| App resources | `resources/` | `icon.png` and `icon.ico`; electron-builder uses this as its build-resources folder and macOS generates `icon.icns` from the PNG |
| Bundler | `../scripts/bundle-backend.py` | Builds `build/backend`: Python runtime, backend `src`, `lib/nam` converter files, the `lib/hx-unbound-floor` tools, optional art |
| Packager | `../scripts/build-macos.sh`, `../scripts/build-windows.py`, `../scripts/after-pack.js` | electron-builder `.dmg` on macOS and the NSIS `.exe` on Windows (ad-hoc signed on macOS when no Developer ID is set) |
| Legacy HX Edit views | `src/renderer/legacy/` | Old injection-only pages kept for guard tests; never loaded by the app and excluded from Electron packaging. `src/renderer/library_card.html` is still the Python library template. |

The electron-builder settings live in the root `package.json` (`buildResources` is `resources`), with
`../electron-builder.config.cjs` supplying the
`afterPack` function. This folder's manifest keeps the app metadata, React/Vite dependencies and the local
`build`/`start`/`devtools`/`test` scripts. Root commands are documented in [../README.md](../README.md).

### Renderer

Both HTML shells name their page in `body[data-page]` and load `src/renderer/app.jsx`. It connects a single
`useHostBridge` host listener before mounting the page with a React 19.3.1 `createRoot`; there is no `flushSync`
and no module-level page initialiser. The host bridge queues preload boot messages until the mounted page registers
its receiver. `LiveBanner` is mounted from the entry when `window.__HX_BOOT__.live` is true and polls
`/api/live` through `useLiveStatus` (the same request order as before); `/api/boot` is used to reload messages after
the unit changes.

* `src/renderer/shared/` holds the bridge (`host/useHostBridge.js`, `host/useLiveStatus.js`), value formatting and
  parameter controls (`controls/format.js`, `controls/useParamDrag.js`, `controls/ParamControl.jsx`), the React
  `LiveBanner`, `DemoTonePanel`, `ConfirmDialog` and `Toast`, and the `FloorPacks/` wrappers over the pure Floor pack
  view models. `format.js` takes the catalog explicitly; `useParamDrag.js` owns the short-lived drag value.
* `src/renderer/focus/FocusContext.jsx` is a `useReducer` context for the Focus server snapshot and UI state
  (picker, Look panel, selection tabs, Floor preview and toast). The stateful components under
  `focus/components/` are prop/context driven, with `useGearCutout` for the transparent image cutout and
  `useFocusLook` for the pure look helpers.
* `src/renderer/workbench/WorkbenchContext.jsx` owns the host server snapshot as one provider-scoped object and keeps
  the reducer's UI/view state beside it. `onServerMessage` updates that snapshot before the Workbench engine
  (`workbench/engine.js`) runs its message logic; the engine receives the same object and publishes view models into
  the context, so it has no second copy of catalog, preset, DSP, library, look, Floor, tone or pin state. The provider
  starts the engine once and supplies `dispatch`, the bridge `ask`, and the message callback.
  `WorkbenchPage` derives the `.app` frame classes from the context view, and all feature components under
  `components/{topbar,chain,inspector,picker,drawers,views}` render and command their models without DOM builders or
  dedicated React roots. The tuner overlay and library drawer drag ghost are React components; the engine only reads
  element geometry for drop targets, chain sizing and native tool-window placement. The pure layout rules stay grouped
  in `workbench/logic/`.
* `src/renderer/floor_packs/` remains framework-free. Its wording, table cells, connection sheet, view models and
  legacy DOM builders are untouched so `lib/legacy/src/nam_library.py` still concatenates them into
  `library_card.html`'s inline script. The React app renders `ArtPacksView` and `FloorChip` from the pure
  `packsView()` / `chipView()` models instead.
* Styles remain separate files (`focus_view.css`, `demo-tone.css`, `live-banner.css`, `floor_packs.css`).
  `workbench.css` is now a thin ordered import sheet over feature files in
  `workbench/styles/` (`base`, `drawers`, `views`, `topbar`, `chain`, `inspector`, `picker`, `layouts`); the import
  order preserves the cascade. Components use class names only. No classic helper script is loaded from either HTML
  page.

`npm run build` runs Vite (`vite.config.mjs`) and writes `build/renderer/`: `workbench.html`, `focus_view.html` and
the hashed component/React bundles under `static/`. `build/renderer` is a build artifact,
not source. In a packaged app it is copied as `Resources/renderer`; Python still reads pictures from the source
`src/renderer` assets passed in `HX_EDIT_UNBOUND_RENDERER`.

### `build/backend` (packaged as `Contents/Resources/backend`)

```
build/backend/
  runtime/           python-build-standalone 3.13.7 (installed with uv) + msgpack, Pillow, pyusb,
                     libusb-package; bin/python3.13 on macOS, python.exe on Windows
  src/               lib/legacy/src: the Python modules only (workbench_demo.py, floor_live.py, …)
  lib/nam/           the 9 bundled NAM converter files; workbench_demo.py looks in lib/nam beside src/
  lib/hx-unbound-floor/  the HX Unbound Floor tools submodule (helix-floor runtime, LICENSE, NOTICE)
  art/               optional picture pack (--with-art)
  manifest.json      what the bundle holds
```

## Run it from a checkout

From the repository root, `npm install` installs the Electron app's npm packages into `node_modules/` and the
backend's development requirements into the project `.venv` (`npm run setup` does the same explicitly). Then:

```bash
npm start
```

In a checkout the app uses:

* the backend sources in `../lib/legacy` — the live Python files, always (`lib/legacy/src`). The copy inside
  `build/backend` is only for the packaged app; set `HX_EDIT_UNBOUND_BACKEND="$PWD/build/backend"`
  to run that bundled layout on purpose.
* the built renderer in `build/renderer/` — `npm start` runs `npm run build` first; Electron serves it at
  `hxapp://app/`. In a packaged app the same Vite output is the `Resources/renderer` extra resource. The source
  `src/renderer/` assets are separately unpacked under `Resources/app.asar.unpacked/src/renderer` for Python's
  pictures and metadata.
* the Python in `build/backend/runtime` if bundled, else a `.venv` in the project or an existing install, else
  `python3`/`python` on `PATH` — each checked for `msgpack` and `Pillow`.
* HX Edit 3.82's `res` folder (usual locations, or a remembered choice); if it is not there the app asks for it once
  and remembers the answer in `~/Library/Application Support/HX Edit Unbound/desktop.json`.

The root `npm install` creates `.venv` with the backend requirements. If a Mac's `python3` has no `msgpack`/`Pillow`,
`brew install python@3.13` then rerun `npm install`, or point the app at a Python of your own:

```bash
HX_EDIT_UNBOUND_PYTHON=/path/to/python3 npm start
```

`requirements-dev.txt` also installs `pyusb` for the live Workbench; on Windows it installs `libusb-package` too.

| Environment variable | Effect |
|---|---|
| `HX_EDIT_UNBOUND_PYTHON` | The Python to run the backend with (tried first) |
| `HX_EDIT_UNBOUND_RESOURCES` | HX Edit 3.82's `res` folder (wins over the saved choice) |
| `HX_EDIT_UNBOUND_BACKEND` | The backend folder to use (instead of `lib/legacy/` in a checkout, or the packaged `backend/`) |
| `HX_EDIT_UNBOUND_DEVTOOLS=1` | View → Developer Tools and Reload in a packaged build |

## Tests

```bash
npm test                                    # node:test: paths, backend, bridge, live, menus, protocol, real backend smoke
.venv/bin/python -m pytest -q               # backend API, catalog, sessions, assets and packaging tests
```

The smoke test starts `workbench_demo.py` and speaks to it over HTTP; it is skipped when this machine has no Python
with `msgpack`/`Pillow` or no HX Edit 3.82 `res` folder.

At this checkout the suites report 66 Node tests passing and 522 Python tests passed with 23 skipped on the
development Mac. Pushing a `v*` tag runs `.github/workflows/release.yml`, which calls the macOS and Windows build
workflows and publishes the `.dmg` and `.exe` on the GitHub Release. The two build workflows can also be run by hand
from the Actions tab.

## Build the self-contained macOS app

```bash
bash scripts/build-macos.sh
```

It bundles the backend and its Python runtime into `build/backend`, then writes
`dist/HX-Edit-Unbound-<version>-mac-<arch>.dmg` (the `.app` also stays in `dist/mac-<arch>/`).
Run it on the Mac whose architecture the app is for (`arm64` or `x64`; `HX_UNBOUND_ARCH=…` names it explicitly).
Options pass through to the bundler: `--skip-runtime`, `--with-art`. Rebuilding deletes managed files in
`build/backend`, so `--skip-runtime` wipes a runtime earlier runs bundled.

Needs:

* **macOS 11 or newer**, Node 22 or newer and npm (`npm install` at the repository root happens on the first build);
* **uv** for the Python runtime (`curl -LsSf https://astral.sh/uv/install.sh | sh`);
* Xcode command line tools (`codesign`) for the ad-hoc signing step;
* network access the first time (runtime, wheels, electron-builder's tools).

Without `uv` or network, `python3 scripts/bundle-backend.py --skip-runtime` bundles the app files only; the app then
runs on a Python already on the machine (see above) — still one window, no browser, no terminal.

The build ad-hoc signs the app (`scripts/after-pack.js`) so it starts on Apple Silicon and opens with the usual
"unidentified developer" right-click → Open on Intel. A Developer ID (`CSC_LINK`/`CSC_NAME`) or notarisation is the
player's own step for distribution.

### Dependencies and `npm audit`

`npm audit` reports nothing: `electron-builder@26.18.0` (and its `app-builder-lib`, `dmg-builder`,
`electron-builder-squirrel-windows`, `@electron/universal`, `node-gyp`) still asks for `minimatch@^9|^10`,
`semver@~7.7.3` and `tar@^7`, whose patched releases only exist in newer majors (`minimatch@11.0.8+`, `semver@7.8.6`,
`tar@8.1+`). `overrides` in `package.json` pins those three to the patched versions; all three keep the APIs
used (`minimatch`, `Minimatch`, `tar.extract`, `tar.create`, the `semver` 7 API), and a full `bash scripts/build-macos.sh`
runs with them. When electron-builder's own ranges move to patched versions, the `overrides` block can be dropped —
`npm audit` will say so.

## TONE3000 Publishable Key

**Workbench → TONE3000 Publishable Key…** saves the key to
`~/Library/Application Support/HX Edit NAM/tone3000-publishable-key`, or removes it. Only `t3k_pub_…` keys are
accepted, and a saved key is never shown again. It is the OAuth `client_id` for the TONE3000 select-tone flow: the
TONE3000 page opens in the default browser and the chosen compatible model is added to the NAM library. There is no
embedded TONE3000 catalogue or audio preview.

## Windows

Windows runs this Electron app too: the same Workbench and the live Workbench over USB, with the app's own Windows
Python runtime (x64).

```powershell
npm install                 # from the repository root: npm + backend dependencies
npm run dist:win            # bundles the Windows runtime, then electron-builder's NSIS installer
```

It needs Windows x64, Node.js 22+, npm, uv and a Python 3.10+ to run the bundler (`scripts/build-windows.py`, which
calls `bundle-backend.py --arch x64`). The result is `dist\HX-Edit-Unbound-<version>-win-x64.exe`.
`bundle-backend.py --skip-runtime` still exists for a build that uses a Python already on the machine. The live
Workbench over USB uses the `libusb-package` DLL bundled beside the app.

## Where things are kept

* `~/Library/Application Support/HX Edit Unbound/` — the app's own `desktop.json` (saved `res` folder) and
  `logs/desktop.log` (backend output, startup details). `%APPDATA%\HX Edit Unbound\` on Windows. `src/main/main.js`
  writes through `src/main/services/desktop-log.js`: the file record is written first, and terminal mirroring stops quietly if the
  launching terminal's stdout pipe has closed.
* `~/Library/Application Support/HX Edit NAM/` — the Python side's data folder: the saved TONE3000 Publishable Key,
  `NAM Library/` (`catalog.json` and captures), `train-venv/` for the optional optimizer tools, and the Workbench's
  converted payload/renders cache. `%LOCALAPPDATA%\HX Edit NAM\` on Windows. `src/main/main.js` passes this folder
  as `LOCALAPPDATA` to the backend on macOS so the Python and Electron sides agree.

The live session's NAM library is persistent; its capture files and the conversions are written there. The demo's
seeded capture library and demo edits are in memory and are not written to either folder.

## How it talks to the page

`workbench.html` posts `{name, value}` messages to `window.hxWebview` and receives `{type, …}` messages back. The
Electron preload exposes that host; no browser-side host is supported:

```
hxapp://app/ (build/renderer)  ⇄  window.hxWebview (preload/preload.js + bridge.js)  ⇄  app protocol  ⇄  http://127.0.0.1:<port>/api/* (Python)
                                                                                 │
                                                                                 └── hx:choose (IPC) ──▶ src/main/ipc/index.js ──▶ src/main/services/library.js: file dialogs, picture resize, upload/download
```

The backend prints one ready line on stdout (`HX_EDIT_UNBOUND_READY {"url": …, "port": …, "boot": {"demo": …, "live": …}}`),
and stops by itself when its stdin closes — so it cannot outlive the app. It serves only the JSON API and HX Edit/art
assets; Electron's `src/main/services/app-protocol.js` serves the static Workbench and Focus pages and the generated `/api/boot.js`.

**Editor | Focus** in the Workbench's top bar opens the **Focus view** (`/focus`): Focus Mode's own page
(`focus_view.html`) in the same window and the same session — the preset, the block you picked and the undo history
are the same, and its **Editor** button comes back. The backend answers those asks (`menu` `focus`, `exit`) with
`{type: "demoNavigate", href}` and the bridge moves the window there.
