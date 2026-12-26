# Changes

This changelog describes the behaviour of the Electron desktop app in this repository. Earlier releases were
script-based macOS/Windows launchers; those are retired and their old manuals are no longer shipped.

## React-owned renderer state and shared controls

- Removed the three classic page scripts (`pane_controls.js`, `live-banner.js`, `demo-helpers.js`) and the
  `CLASSIC_SCRIPTS` Vite copy plugin. Their behaviour now lives in ES modules under `src/renderer/shared/`:
  explicit-catalog formatting, `useParamDrag`/`ParamControl`, `useHostBridge`, `useLiveStatus`, `LiveBanner` and
  `DemoTonePanel`. The HTML pages load `/api/boot.js` and the module entry only.
- `app.jsx` connects the host bridge before mounting and no longer uses `flushSync` or controller initialisers.
  Focus View now has a `useReducer` `FocusContext` and context-driven header, stage, deck, Floor preview, picker,
  Look and chain-strip components; `focus-controller.js` is gone.
- Workbench has a reducer-backed `WorkbenchContext`, a React page shell and the target feature component/hook
  folders. The engine in `workbench/engine.js` is started by the provider, and all full views, drawers, the chain
  board, inspector, picker, half views, mini-chain, tool card, TONE3000 tray and dialogs are React components fed by
  context models. The transitional `workbench/runtime.js`, `useWorkbenchRuntime`, the actions-current bridge and every
  dedicated React root are gone. The Workbench's pure layout modules and all six `floor_packs/` view-model modules
  remain framework-free, and `library_card.html` keeps using the inline concatenation path. React `ArtPacksView` and
  `FloorChip` render the same models in both pages.
- The Workbench server snapshot now has one owner: the provider-scoped object is updated before the engine handles a
  host message and is read by the engine and its React views alike; the engine no longer keeps catalog/state/DSP/
  library/look/Floor/tone/pin copies. The `.app` layout, full and half classes are derived from context view state.
  The tuner overlay and library drawer drag ghost are React-controlled, and the remaining dead DOM builders were
  removed. The engine now only reads element geometry for drag targets, chain sizing and native tool placement.
- The preload contracts (`#save`, `#tuner`, `window.hxWebview`, `window.__HX_BOOT__`) are unchanged, and the Node
  and Python guard suites were updated in lockstep with the removed sources.
- Workbench CSS is split into feature sheets under `workbench/styles/`; `workbench.css` is an ordered `@import` sheet so
  the cascade remains the same while the styles it contains live beside their features.

## Pure-Python HLX converter

- Replaced the optional Rust `hxconv` helper with pure-Python modules `hlx_convert.py` and `hlx_models.py` under
  `lib/legacy/src/`. `.hlx` export and edit-plan import keep the same live-session behaviour and app API.
- Removed `tools/hxconv` and `scripts/build-hxconv.py`, and removed hxconv staging from `bundle-backend.py`. Building
  needs no Rust/cargo toolchain; the converter reads HX Edit's `.models`, `HX_ModelCatalog.json` and `Helix.sym`
  directly.

## Python backend under lib/legacy

- Moved the Python backend from `backend/` to `lib/legacy/`: the modules are `lib/legacy/src/`, the pytest suite is
  `lib/legacy/tests/`, and its requirements live beside them. The bundler reads `lib/legacy/src`; the generated bundle
  remains `build/backend/` and is still packaged as `Resources/backend/`.
- Updated the checkout path lookups for the renderer, NAM converter and Floor tools, the Python test and Node probe
  roots, the root setup script, `pyproject.toml`, `.gitignore`, and the documentation. Resolution keeps both the
  checkout layout and the existing bundled layout working.

## Root-level converter and Floor-tool library

- Moved `backend/lib/` to root `lib/`: the bundled NAM converter files are `lib/nam/` and the HX Unbound Floor tools
  submodule is `lib/hx-unbound-floor/`. The submodule path and `.gitmodules` section use the new location, and the
  gitignored training clone is now `lib/nam/helix-lt-nam-fit/`.
- Updated runtime lookups in `library_backend.converter_path()`, `demo_session`, `floor_send.tools_root()`,
  `floor_store`'s CLI default, and the NAM converter error text. The bundler still stages the same paths inside the
  backend bundle (`build/backend/lib/nam` and `build/backend/lib/hx-unbound-floor`), so the packaged layout does not
  change.
- Updated the bundler/setup path roots, layout tests and documentation links. The converter and Floor tools now
  resolve from the repository root when running from a checkout.

## Root-level Electron project

- The `frontend/` wrapper is gone. Its directories now live at the repository root beside `backend/`, `docs/` and
  `scripts/`: `src/` (main, preload, renderer and shared), `resources/` (app icons), `test/` (Node tests), and the
  generated `build/` and `node_modules/`. `vite.config.mjs` moved to the root too.
- The former `frontend/package.json` was merged into the root `package.json` (product metadata, Electron `main`,
  React/Vite/Electron dependencies and their scripts); the former `frontend/package-lock.json` became the root
  lockfile. `npm install`, `npm start`, `npm run build`, `npm test` and the build scripts now run from the repository
  root. Root `npm install` installs the npm dependencies, and its postinstall now only sets up the Python backend so
  it does not recurse through the root install.
- Vite writes `build/renderer`, the backend bundle is `build/backend`, and electron-builder reads `src/`, `resources/`
  and the root manifest directly. The moved frontend guide is [FRONTEND.md](FRONTEND.md). CI workflows, path tests,
  backend UI-asset discovery and the build/setup scripts follow the root layout.

## Main-process IPC and service folders

- The Electron main process is now organised under `src/main/`: `main.js` and `menu.js` stay at its root,
  Electron IPC registration and window-message helpers moved to `ipc/index.js`, and the main-process infrastructure
  modules moved to `services/` (`app-protocol.js`, `backend.js`, `desktop-log.js`, `library.js`, `live.js`,
  `paths.js`). `workers/` is reserved for future Node `worker_threads`; there is no main-process worker today — the
  long-running library and optimizer jobs are Python backend threads.
- `main.js` now supplies dynamic window/library getters to `registerIpc(...)`; the sender guards, Workbench choose /
  export handlers, key-window handlers and window messages are kept together in the IPC module. The backend
  supervisor remains a service, not a worker, because it manages a long-lived HTTP backend child process.
- Added Node tests for the IPC sender guards, dynamic library lookup, key-window handling and window messages, and
  extended the layout guard for `ipc/`, `services/` and `workers/`. The frontend suite is now 66 tests.

## Bundled model pictures

- Workbench and Focus View now always draw stock model pictures from the app's own generated render set in
  `src/renderer/images/helix_model_icons/hxedit`, instead of HX Edit's `res/icons_models` (or a prepared
  copy's `icons_models_3d`). The bundled set uses HX Edit's stock picture names, so `icons.json`, optional full-size
  renders and the Floor-art path keep matching it. `focus_view.art_folders(settings)` no longer takes an HX Edit
  resource path; capture icons, model-chain pictures and Floor backgrounds stay app assets.
- Floor Send already supplied the app's own model pictures through `floor_send.models_folder()` and the tools'
  `HX_ART_DIR`. The bundled Floor tools still need HX Edit's catalog/ID metadata and its icon directory listings to
  build their picture mapping.
- Added [DEPENDENCY.MD](DEPENDENCY.MD), linked from the docs index and the setup guides: it lists the remaining HX
  Edit data needed at startup, for live USB, for `.hlx` import/export and for the Floor tools, and what must replace
  each item before HX Edit can be uninstalled.

## Electron process layout

- The Electron frontend's source is now split by process in the conventional layout: `src/main/` for the
  main process (its root `main.js` and `menu.js`, with `ipc/` and `services/` as described above), `src/preload/`
  for both preloads and their page-host bridge, `src/renderer/` for both React pages, their assets and the
  TONE3000 key window page, and `src/shared/` for code both sides import. `package.json` now
  points its Electron `main` at `src/main/main.js`.
- IPC channel names (`hx:messages`, `hx:choose`, the key window's `hx:key-*` calls, …) are declared once in
  `src/shared/ipc.js` and used by both the main process and the preload scripts instead of being repeated as string
  literals on each side.
- The app icons moved from `build/` to `resources/`; electron-builder now uses `resources` as its
  build-resources folder (macOS generates `resources/icon.icns` from `resources/icon.png`). The generated icon is
  still gitignored.
- The layout is covered by tests: source is restricted to those four folders, the Electron entry and preload paths are
  checked, and the shared IPC contract must remain unique and wired on both sides. The frontend suite is now 65 tests.

## Desktop log survives a closed terminal

- The desktop logger mirrored each line to the terminal with `console.log` before writing `logs/desktop.log`. If the
  terminal or script that launched Electron had gone away, its stdout pipe was closed; the next log line threw an
  unhandled `EPIPE` and Electron showed an Uncaught Exception dialog. Because the terminal write came first, that
  line was also missing from the file. This could surface around the Floor Send handover and relaunch.
- `src/main/services/desktop-log.js` now writes the file record first and mirrors it to stdout only as a best-effort extra. A
  terminal stream error stops mirroring without throwing, and later log lines still reach the file.
- Node tests cover a healthy terminal stream, a pipe that fails with EPIPE, a synchronous stream error, and a child
  process whose stdout pipe is closed by its parent. The frontend suite is now 62 tests.

## React 19 renderer

- The two Electron renderer pages now use React 19.3.1 (`createRoot` + `flushSync`) and Vite 8. The Workbench is split
  into `WorkbenchPage` plus header, side, chain board, inspector, tool, view and firmware-note components; Focus View
  is split into `FocusPage` plus header, stage, look, picker, Floor-preview and deck components. The source is in
  `src/renderer/workbench/` and `src/renderer/focus/`.
- The existing page logic was moved out of the HTML into ES-module controllers (`workbench-controller.js`,
  `focus-controller.js`). The React entry renders the component shell and then initialises the controller, which
  still owns the detailed canvas/controls logic. Shared classic helpers stay preloaded by the page.
- Vite builds `build/renderer/` (HTML, hashed React bundles under `static/`, classic helpers and CSS); it is
  a generated, gitignored tree. `npm start` builds first, the desktop build scripts run the build before packaging,
  and Electron serves `Resources/renderer` in the packaged app. Python keeps reading pictures from the source
  `src/renderer` assets via `HX_EDIT_UNBOUND_RENDERER`.
- Component styles are separate stylesheets. The Art packs CSS string that was injected by the Art packs script moved to
  `floor_packs.css`, linked by both pages; the React components and controllers contain no embedded style blocks.

## Floor Check without a restart

- “Check the Floor now” opened the separate send window, but the live Electron app kept the Floor’s USB interface.
  The old close routine only looked for HX Edit’s Windows window, so on macOS the window kept retrying a busy
  interface and stayed on “Waiting for HX Edit to let go of the Floor”. The Windows title match also missed the
  Electron app’s current title.
- Check now runs inside the live session: `LiveSession.check_floor_status` closes that session’s USB editor just for
  the status tool (`floor_send.read_floor`), then opens a fresh Editor and reloads the edit buffer. The Electron app,
  its window and its undo history stay in place; there is no quit/relaunch for a check. On the connected Floor the
  request completed in about two seconds and the session was still live afterwards.
- Send to Floor and Apply now still use the separate send window. They ask Electron to quit through the
  `HX_EDIT_UNBOUND_FLOOR_HANDOVER` stdout line; the main process handles it with `app.quit()`, whose normal shutdown
  stops the backend and releases USB, and the window reopens the app through the existing relaunch command. This works
  on macOS and Windows without platform window enumeration. Added backend and Node tests for that handover line.

## Focus View block picture

- Focus View's large block canvas was blank after the move to Electron's `hxapp://` renderer, while the chain-strip
  thumbnail still showed. The picture loader set `crossOrigin = 'anonymous'`, asking Electron's custom protocol for a
  CORS response it does not provide; the image errored, the canvas stayed 1 x 1 and the gear was hidden. The pictures
  are served same-origin under `/assets/`, so they now load directly and their pixels remain readable for the
  transparent outline cut. The Floor preview's block picture uses the same canvas and is fixed too.

## NAM converter folder and bundled HX Unbound Floor tools

- The nine bundled NAM converter files (`nam2ir.py`, `hx_ctl.py`, `hx_dfu_reboot.py`, `nam_lite.py`, `nam_pack.py`,
  `sasm.py`, `ssim.py`, `recips_table.json`, `LICENSE`) moved from `lib/` to `lib/nam/`. Every backend
  path and the bundler follow them; the optional `helix-lt-nam-fit` runtime clone stays beside the converter at
  `lib/nam/helix-lt-nam-fit/` (gitignored), and the bundle stages `lib/nam/` beside `src/`.
- HX Unbound Floor is now the pinned git submodule `lib/hx-unbound-floor` (commit `fb5fd6c`, the Floor tool
  contract 9). `npm install` / `npm run setup` initialise the submodule, the test and build workflows checkout it
  recursively, and `bundle-backend.py` copies `helix-floor/` plus the licence files to `lib/hx-unbound-floor/`.
  `floor_send.tools_root` finds the bundled checkout without `HX_UNBOUND_FLOOR` or the `floorTools` setting; those
  overrides still select another checkout.
- Art packs' newer Floor tools need the bundled `libusb-package` on macOS as well as Windows. It is now in
  `requirements-dev.txt` and both bundled runtimes, so `floor_send.readiness` on this Mac now reports only the
  firmware builder's `.live.json` as missing. The Floor tool's own `helix-floor/floor/auto/live.json` is also
  recognised for the developer file.
- `hx_resources.find_resources` is the shared HX Edit 3.82 resource lookup. It accepts `HX_EDIT_RES` and
  `HX_EDIT_SOURCE_DIRECTORY`, and finds the macOS app bundle's `Contents/Resources` as well as the Windows install.
  This fixes the Floor-tool readiness check that previously called HX Edit missing on macOS.
- The Floor tool's capture-set send/look/status contract now runs against its own stand-in Floor (6 tests pass with
  `HX_EDIT_RES`); a read-only `floor_look.py status` through `floor_send.read_floor` was also checked against the
  connected physical Floor (manifest/store and firmware read, no write). A real Send/Apply still needs the firmware
  developer file, which is not in this repository; the page reports that one missing piece.

## Live library, slots, assignments, Levels, optimization and TONE3000

- The live session now owns the persistent NAM library from `nam_library.Library` (`library_backend.py`) instead of
  an empty placeholder. NAM/IR actions, library edits, import/export and picture uploads are wired for the live
  session; the library files live under `<HX Edit NAM>/NAM Library`.
- Added the Line 6 User IR protocol to `floor_usb.py` (list, descriptor, sample read, upload, clear, rename) with
  `ir_wav.py` for host WAV conversion. `live_slots.py` verifies slots by content id, installs, previews in slot 128,
  clears, tracks Pedal/Light 16/Light 14 version slots, and merges the resulting captures into the page's state.
- `helix_assign.py` + `live_assign.py` read and write controller/footswitch assignments: parameter controller,
  travel, MIDI CC, bypass footswitch, footswitch label/colour/momentary mode and bypass MIDI CC.
- `live_levels.py` implements Levels over the live session: recorder, scan of the loaded setlist's presets and
  snapshots through USB audio, per-snapshot output-Level trims, Apply, Undo and routing restore. A scan never saves;
  a multi-preset Apply saves the changed presets.
- `library_backend.py` runs the optimizer/light-version jobs and the optional training-tools download
  (`nam_optimize`, `nam_light`, `nam_tools`), with A/B `Hear` renders (`nam_ab`). Training tools install to
  `<HX Edit NAM>/train-venv`; the jobs report progress and can be cancelled.
- Added the TONE3000 select-tone flow (`tone_session.py`): the saved Publishable Key is the OAuth client_id, the
  site's choose-tone page opens in the default browser, and the first compatible A2 model is downloaded into the
  library. The Workbench's TONE3000 view is now this flow, not the retired embedded browser.
- Background work queues messages through `SessionBase.push()`, and the Workbench polls `{name: "poll"}` every 500 ms.
  This is how Levels, optimizer, TONE3000 and library conversion progress reach the page.
- On macOS `src/main/main.js` passes Application Support as `LOCALAPPDATA` to the backend so the Python library,
  training tools, Level data and the TONE3000 key share the documented folder.
- Packaging adds the audio packages (`numpy`, `sounddevice`, `soundfile`) to the bundled runtime. The demo still
  keeps its in-memory sample library and does not run the live slot scan, Levels or training jobs.

## Live preset naming, JSON export and Floor look / Art packs

- The live session can rename the **stored preset** after a confirmed Save. The page's pending-name flow now sees
  `presetRenameReady`, and `rename {what: 'preset', …}` uses HX Edit's Librarian operation 3 with a fallback to
  editor command 6 on units that refuse the first form. The setlist's names are read back before the outcome is
  reported; the edit buffer and undo history are untouched.
- The live session exports the Workbench's preset JSON (same shape as the demo's export) plus a `blob` field with
  the edit-buffer document; the top-bar Save shortcut and File → Export Preset JSON now work in a live session.
  Importing that live-exported JSON puts the blob back into the edit buffer. A demo-format JSON (without the blob)
  is also imported through the Workbench validator and rebuilt as snapshot parameters; it supports the model kinds
  the live session can place. A single `.hlx` preset exports and imports live through the hxconv helper (its chain
  only on import); `.hls`/`.hlb` containers remain offline-demo commands.
- The live session reads the unit's setlist names and can show another setlist's preset names (`state.setlists`,
  `state.looking`) without loading anything; a preset chosen in that list loads through the normal setlist/number
  path. The FakeEditor and USB fake cover this flow.
- `live_floor.py` wires the Workbench's Floor look and Art packs views to `floor_send.FloorActions`. The live session
  loads the look settings from `settings.json`, persists look/gear choices and Save for the Floor writes
  `floor-send.json`. Art-pack downloads, Show gear as, Send/Apply, Check and Restarted are handled; missing
  `hx-unbound-floor` tools or the firmware `.live.json` are reported by the existing page state.
- `src/main/main.js` passes the Electron relaunch command to the backend so the separate Floor send window can
  reopen the app after its work.
- `helix_native` also reads HX Edit's plain `.hlx` JSON (in addition to the encoded container wrapper).
- Added `tools/hxconv`, a small Rust helper using hx-catalog. `scripts/build-hxconv.py` builds it; bundle-backend
  builds and copies it into the bundle's `bin/`. The live session's File → Export Helix File writes a real `.hlx`
  HX Edit `L6Preset` document with the Helix Floor `device`/`device_version` fields the envelope uses. The export
  dialog follows the backend's filename extension: `.hlx` for the live session, `.hls` for the demo's conservative
  export. `.hls`/`.hlb` container import/export stays in the offline demo.
- On a connected Helix Floor, hx-catalog's rebuilt `.hlx` blob was written and read back empty; hx-catalog's own code
  states that the pedal refuses such rebuilt documents (the per-number wire widths and engine tags are not carried
  by `.hlx`). The live import now uses an `hxconv plan` edit list and the unit's model, typed-parameter and bypass
  commands instead: it clears the old blocks, verifies the read-back and restores the previous edit buffer on any
  refused step. Paired-cab settings and unnamed trailing parameter values stay at the unit's defaults and are
  reported. Snapshot values, endpoints and controller assignments remain the live preset's own.
- Hardware also showed the Helix Floor refuses Librarian rename opcode 3 and accepts editor command 6 only with a
  fixed 16-byte, NUL-padded name; unpadded names left stale bytes after the new label. `rename_preset` now sends that
  field and falls back to the Librarian form only when the editor form is refused.

## Documentation refresh

- Rewrote the user documentation around the current Electron app: platform guides, the Floor setup and live
  workflow, product status and the English/French manuals.
- The separate macOS manuals were folded into the platform-neutral manuals. The manuals no longer describe the
  retired `setup-macos.sh`, `setup.ps1`, `start.ps1` or HX Edit-injection workflow.
- Documented the wired live library/slot/assignment/Levels/optimization/TONE3000 tools and the remaining boundary:
  the offline demo keeps its in-memory sample library; live preset JSON export, stored-preset rename and Floor
  look/Art packs are now documented as wired. Live preset-JSON export and import (live and demo formats) and
  setlist browsing/loading work; a single `.hlx` preset works live through hxconv, while `.hls`/`.hlb` containers
  remain offline-demo commands.
- Documented current data locations (the app's `desktop.json` and log, and the TONE3000 key). Demo library and demo
  edits are session-only.
- Documented the Electron preload's override of the top-bar Save button: it, and the Ctrl/⌘+S shortcut, run preset-JSON
  export. The confirmed live flash save is reached from the **Save** control in the **Presets** view.
- Screenshots from earlier UI builds are retained as an archive and are no longer used in the manual.

## Electron-only application

- Electron is the only page host on macOS and Windows. The renderer is static content in
  `src/renderer/` served by Electron's `hxapp://app/` protocol. The Python backend serves only the JSON API and
  HX Edit/art assets; it does not serve pages, scripts or styles. `/api/boot.js` is generated by Electron from the
  backend's boot configuration.
- Removed the native platform layer and all HX Edit-injection/launcher code (the Windows C#/WinForms/WebView2
  helpers, the macOS Objective-C/Frida helpers, the native panes, the TONE3000 browser driver and the old script
  launchers). HX Edit 3.82 is now only a source of local catalog files and (for USB) the platform library/driver.
- The preload exposes `window.hxWebview` through `contextBridge`; `window.chrome.webview` and the plain-browser host
  are gone. The Workbench and Focus view share the same page protocol and the same session.
- The interface has three built-in layouts — Workbench, Classic+, and Rig on stage — plus the Focus view, the DSP
  display, the tuner and the top-bar snapshot/tempo controls.

## Live Workbench over USB

- `backend/src/floor_usb.py` implements the Line 6 MessagePort/editor protocol over USB (`0x14` load preset,
  `0x15` set edit buffer, `0x16` get edit buffer, `0x17` current preset, `0x47` save preset, `0x4f` HX Unbound
  identify query and the librarian preset list) using `pyusb`; macOS uses HX Edit's `libusb-1.0.0.dylib`, Windows
  uses the bundled `libusb-package` DLL.
- `helix_blob.py` reads and writes the unit's `l6-helix` edit-buffer blob without rounding round-tripped sections.
  `floor_live.py` turns it into the Workbench's state and writes edits back: parameters, bypass, Mono/Stereo,
  models, add/remove/move, tempo, snapshots (recall, per-snapshot values/bypass and name), routing, preset load and
  undo/redo.
- A confirmed **Save** writes the edit buffer to the preset's stored slot. It is a flash write and requires the
  page's explicit confirmation. Without a unit, or with HX Edit holding the interface, the backend falls back to the
  in-memory demo and the banner explains why.
- A five-second `/api/live` check follows unit-side changes (a preset switch or a knob move) and reloads the page's
  state. **File → Reload From Helix Floor** re-reads the unit and clears the session undo history.
- Capture/IR/library actions, assignments and the NAM/IR slot tools are wired into the live session (see the section
  above); the demo still simulates them in memory.

## NAM library and files (offline demo)

- The offline demo opens an in-memory preset and a temporary capture library, including a few seeded captures and IR
  slots. It accepts `.nam` files/folders, a picture per capture, Helix `.hlx`/`.hls`/`.hlb` containers and the app's
  preset JSON; it can export the loaded preset JSON, a conservative HLS and `.nam` captures.
- The live session now uses the persistent library, conversion/inventory code and slot verification; the demo still
  uses an in-memory sample library but TONE3000 downloads are mirrored into it. Demo imports are not written to the
  shared `HX Edit NAM` library.
- The demo converts an imported `.nam` to an A2 Lite `.wav` when the bundled converter can handle it, and reports
  why when it cannot. It never writes to the Floor.

## Packaging, builds and releases

- Root npm commands are the single entry point: `npm install` (both halves), `npm start`, `npm test`,
  `npm run dist:mac`, `npm run dist:win` and `npm run bundle:backend`.
- Both desktop builds bundle a Python 3.13 runtime (`python-build-standalone` via `uv`), the backend `src/`, the
  converter files from `lib/nam/`, the HX Unbound Floor tools from their submodule, the audio packages needed
  by Levels/A-B and `libusb-package` on both platforms.
- The macOS build writes `dist/HX-Edit-Unbound-<version>-mac-<arch>.dmg`; the Windows build writes
  `dist/HX-Edit-Unbound-<version>-win-x64.exe` (NSIS). Both are produced by reusable GitHub workflows.
  Pushing a `v*` tag builds both and publishes the `.dmg` and `.exe` on the GitHub Release.
- Tests run on macOS and Windows for pushes to `main` and pull requests. The Python suite is configured in
  `pyproject.toml` under `backend/tests`; the frontend uses `node --test`.
- The packaged renderer is unpacked from the app asar so the separate Python process can read pictures and metadata
  through `ui_assets.UI`; the Electron main process passes that path in `HX_EDIT_UNBOUND_RENDERER`. The Python
  backend never carries a copy of the renderer.

## Earlier history

- The project began as a launcher that ran a patched local copy of HX Edit with NAM, TONE3000 and Floor tooling
  injected. Those launchers, the Frida/WebView2 integration, and the portable ZIP/script installers have been
  removed.
- The live USB editor, the NAM A2 Lite converter, the Helix Floor/LT USB protocol work, the shared NAM/IR slot
  rules and the Level presets experiments came from that earlier work. Some of their backend modules remain as
  reference and test material; only the functionality described in the current manual is wired into the Electron UI.
- Credits and upstream lineage are in [README_UPSTREAM.md](README_UPSTREAM.md).
