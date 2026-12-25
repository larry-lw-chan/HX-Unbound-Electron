# HX Edit Unbound on Windows

HX Edit Unbound is the same standalone Electron desktop app as on macOS. It carries its own Python backend and
Windows Python runtime, so a player needs no Python, Node.js or terminal; the optional TONE3000 selection uses the
system browser. Line 6 HX Edit 3.82 is needed as a **data source** for its local model catalog and (for live USB) its
driver; HX Edit is never started or patched.

## Requirements

| | |
|---|---|
| Windows | 64-bit Windows 10 or 11 |
| HX Edit | Official Line 6 **HX Edit 3.82**, normally in `C:\Program Files (x86)\Line6\HX Edit` |
| Helix | A Helix Floor with the [HX Unbound Floor](https://github.com/Suddl3/hx-unbound-floor) firmware for NAM editing and live USB |
| Driver | The Line 6 USB driver installed by HX Edit (needed for live USB) |
| Optional | A TONE3000 account and its **Publishable Key** (`t3k_pub_…`) |

The code recognises Helix Floor and Helix LT USB product IDs. No hardware is required to open the offline demo.

## Install

1. Install official Line 6 **HX Edit 3.82** (with its Line 6 USB driver).
2. Download `HX-Edit-Unbound-<version>-win-x64.exe` from the project's **Releases** page and run the NSIS installer.
3. An unsigned build may trigger Windows SmartScreen: choose **More info → Run anyway**.
4. Start **HX Edit Unbound** from the Start menu.

On first launch the app searches the usual HX Edit folders for the `res` directory. If it cannot find it, it asks
you to select the folder (you may select `HX Edit`, its folder, or `res`). The answer is remembered in the app's
`desktop.json`.

## Use

- With **no Helix connected**, the Workbench opens an in-memory demo preset. Its banner says that it is the offline
  demo.
- With a **Helix Floor connected on USB**, close HX Edit first and start HX Edit Unbound. The banner should say
  `LIVE` and name the unit and loaded preset. Edits then go to the Floor's edit buffer; the **Presets view's Save**
  is the separately confirmed flash write. The top-bar **Save** button and Ctrl+S export preset JSON in this build.
- With HX Edit running, the app cannot open the same USB interface. It falls back to the demo and the banner
  explains why. Quit HX Edit and restart HX Edit Unbound to try again.
- **Editor | Focus** switches to the Focus view, a larger view of the selected block. The Focus view shares the
  preset, selection and undo state with the Workbench; its **Editor** button returns.
- The **Tuner** button (Workbench → Tuner, or Ctrl+T) listens to an audio input. Choose the Helix USB audio input in
  the tuner when it is offered.
- With a live Floor, **Library** reads and writes its 128 User IR slots, installs or previews NAM captures, and keeps
  the NAM library on this PC. **Bypass and controllers** edits a block's assignments, and **Levels** scans and trims
  output levels through the recorded guitar or NAM input. The first optimizer/version job offers the training-tools
  download; **Hear** then plays a loudness-matched original/version pair on this PC.
- **TONE3000** (the rail button) opens TONE3000's choose-tone page in your browser. After you select a tone, its
  first compatible A2 model is added to the NAM library. This build does not embed a TONE3000 catalogue or preview.
- After a confirmed live **Save**, the preset name in the top bar can be changed; the stored name is written back
  and read again. The top-bar Save shortcut exports the live preset as preset JSON, and a JSON exported live can be
  imported back. Demo-format preset JSON also imports live for the model kinds the session can place. **File → Export
  Helix File…** writes an HX Edit `.hlx` preset and **Open Helix File (.hlx)…** applies its chain as edits with the bundled
  `hxconv` helper; `.hls`/`.hlb` containers remain a demo command. The Presets view can look at another setlist's
  names and load a preset there.
- **Floor look → Save for the Floor** keeps your look choices and writes `floor-send.json`. **Art packs** downloads
  and Send/Apply use the bundled HX Unbound Floor tools (the `backend/lib/hx-unbound-floor` submodule; set
  `HX_UNBOUND_FLOOR` to use another checkout) and the firmware builder's `.live.json` developer file; the page says
  what is missing.

The full controls, current limitations and data locations are in the [English manual](guide/manual-en.html) or
[French manual](guide/manual-fr.html). The live-session boundary is in [FLOOR-WORKFLOW.md](FLOOR-WORKFLOW.md).

Windows live USB uses the bundled `pyusb` and the `libusb-package` DLL. If those are missing, the app can still run
the offline demo but cannot edit a connected Floor.

## Build from a checkout

Requirements on the build machine: Windows x64, Node.js 22 or newer, npm, `uv`, and Python 3.10+ to run the bundler.

```powershell
npm install                 # frontend npm packages + backend dev requirements into .venv
npm start                   # run the Electron app
npm test                    # frontend node --test suite
.venv\Scripts\python.exe -m pytest -q
npm run dist:win            # bundle Windows runtime + build the NSIS installer
```

The result is `frontend\dist\HX-Edit-Unbound-<version>-win-x64.exe`. `python scripts\build-windows.py` runs the same
steps with extra arguments passed to the backend bundler. `--skip-runtime` keeps a smaller bundle that uses a Python
already on the machine; rebuilding the bundle first deletes managed files in `frontend\build\backend`, so
`--skip-runtime` also removes a runtime from an earlier build.

The native `.hlx` converter is built from `tools/hxconv` by `bundle-backend.py` and needs Rust/cargo on the build
machine. In a checkout, `python scripts\build-hxconv.py` builds it into `backend\bin\` without making a bundle.

Developer-only environment variables:

| Variable | Effect |
|---|---|
| `HX_EDIT_UNBOUND_RESOURCES` | The HX Edit 3.82 `res` folder; wins over the saved choice |
| `HX_EDIT_UNBOUND_PYTHON` | Python interpreter used for the backend, tried first |
| `HX_EDIT_UNBOUND_BACKEND` | Backend folder to run instead of the checkout or packaged backend |
| `HX_EDIT_UNBOUND_DEVTOOLS=1` | View → Developer Tools and Reload in a packaged build |
| `HX_EDIT_NAM_TRAIN_PYTHON` | A Python with the training packages (`torch`, Neural Amp Modeler) for optimization/A-B |

## Where things are kept

| Path | Contents |
|---|---|
| `%APPDATA%\HX Edit Unbound\desktop.json` | The remembered HX Edit `res` folder |
| `%APPDATA%\HX Edit Unbound\logs\desktop.log` | Startup, backend and fatal-error output |
| `%LOCALAPPDATA%\HX Edit NAM\tone3000-publishable-key` | The saved TONE3000 Publishable Key, when you save one |
| `%LOCALAPPDATA%\HX Edit NAM\NAM Library\` | The live session's persistent NAM library (`catalog.json` and the capture files) |
| `%LOCALAPPDATA%\HX Edit NAM\train-venv\` | The optional Python environment for optimization and A/B |
| `%LOCALAPPDATA%\HX Edit NAM\workbench\` | Converted payloads, A/B renders and work files |
| `%LOCALAPPDATA%\HX Edit NAM\settings.json` | Floor look and Show gear as choices |
| `%LOCALAPPDATA%\HX Edit NAM\workbench-prefs.json` | Levels preferences |

The live NAM library is persistent. The demo's seeded capture library, preset and edits live in memory for the run
and are not written to disk. A TONE3000 selection is downloaded into the persistent library and mirrored into the
demo's in-memory copy.

## Troubleshooting

| Symptom | Check |
|---|---|
| The app asks for HX Edit every launch | Confirm the selected folder contains `HelixModelDefs.bin`, `HX_ModelCatalog.bin` and `HelixControls.json`; or set `HX_EDIT_UNBOUND_RESOURCES` |
| Banner says the demo is active although a Floor is connected | Quit HX Edit completely; check the Line 6 USB driver under Device Manager |
| No live session and the banner names `pyusb`/`libusb` | Use the bundled build (it includes `libusb-package`), or rerun `npm install` for a development checkout |
| The app cannot start: no Python runtime | Rebuild with the bundled runtime, or point `HX_EDIT_UNBOUND_PYTHON` at a Python with `msgpack` and `Pillow` |
| Save does not appear to work | The top-bar **Save** and Ctrl+S export preset JSON. Use the **Save** control in the **Presets** view in a live session and confirm the flash write |
| A NAM slot shows the wrong name or "IR" | Let Library read the slots again. Matching is by content id; a capture that is not in the library remains a plain IR |
| Optimization or Hear reports that the training tools are missing | Accept the one-time download, or set `HX_EDIT_NAM_TRAIN_PYTHON` to a Python that imports `torch` and has `nam` installed |
| Need the cause of a startup failure | Read the tail of `%APPDATA%\HX Edit Unbound\logs\desktop.log` |

## Manuals and further reading

- [Manual — English](guide/manual-en.html) · [PDF](guide/HX-Edit-Unbound-Manual-EN.pdf)
- [Manuel — français](guide/manual-fr.html) · [PDF](guide/HX-Edit-Unbound-Manual-FR.pdf)
- [Floor setup](FLOOR-SETUP.md) and [live workflow](FLOOR-WORKFLOW.md)
- [What's new](CHANGES.md) and [project README](../README.md)
