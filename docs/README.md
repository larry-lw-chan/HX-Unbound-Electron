# HX Edit Unbound documentation

This directory is the documentation index for **HX Edit Unbound**, the standalone Electron Workbench for the
Line 6 Helix Floor. The current app is one cross-platform desktop application; the earlier script launchers and
HX Edit injection tools are retired.

## Start here

| If you want to… | Read |
|---|---|
| Install and use the app on macOS | [HX Edit Unbound on macOS](README-MACOS.md) |
| Install and use the app on Windows | [HX Edit Unbound on Windows](README-WINDOWS.md) |
| Read the full user manual | [Manual — English](guide/manual-en.html) · [PDF](guide/HX-Edit-Unbound-Manual-EN.pdf) · [Manuel — français](guide/manual-fr.html) · [PDF](guide/HX-Edit-Unbound-Manual-FR.pdf) |
| Connect a Helix Floor over USB | [Floor setup](FLOOR-SETUP.md) |
| See what the app still takes from HX Edit | [HX Edit dependencies](DEPENDENCY.MD) |
| Edit the preset that is on the Floor | [Live Workbench workflow](FLOOR-WORKFLOW.md) |
| See what changed in this version | [Changes](CHANGES.md) |
| Understand the product direction | [Product vision](PRODUCT-VISION.md) |
| Know how optimization and A/B work now | [Optimization and A/B](OPTIMIZE-AB.md) |
| Build from source or work on the repository | [README](../README.md#build-the-desktop-app-with-npm) · [Electron app guide](FRONTEND.md) · [AGENTS.md](../AGENTS.md) |
| Read the upstream project history | [Upstream projects](README_UPSTREAM.md) |
| Read the French packaging note | [Notes sur le runtime Python](NOTES-portable-runtime-fr.md) |

## What the current build does

- Edits a Helix Floor's live edit buffer over USB when the unit is connected and HX Edit is closed.
- Falls back to an in-memory demo preset when no unit answers or HX Edit holds the USB interface.
- Provides three Workbench layouts, a block picker, parameter editing, bypass, snapshots, tempo, routing changes,
  undo/redo, Focus view, a tuner and a DSP meter.
- Reads, verifies and writes the Floor's User IR slots over USB: the persistent NAM library, capture/version
  installation, slot-128 preview, slot clearing, content-id verification and capture export.
- Reads and edits controller/footswitch assignments (parameter controller, range, MIDI CC, bypass footswitch, label,
  colour and momentary mode) from the preset's assignment tables and the unit's switch settings.
- Runs Levels: scans the loaded setlist's presets/snapshots through the recorded guitar or NAM input, then applies
  output-Level trims per snapshot, with Undo. The live session offers it; the in-memory demo does not.
- Makes Pedal, Light 16 and Light 14 versions and listens to A/B renders on the PC, after the optional training tools
  are downloaded.
- TONE3000 selection: opens TONE3000's own choose-tone page in the default browser, downloads the first compatible
  A2 model and adds it to the NAM library. It is not a built-in TONE3000 catalogue or preview.
- Renames a saved live preset from the top bar and exports the live preset as preset JSON (with its edit-buffer blob,
  which can be imported back live). Demo-format preset JSON also imports live for the model kinds it can place;
  `.hlx` export/import uses the built-in Python converter and HX Edit's `.models` catalog; an import applies the
  file as model, parameter and bypass edits, verifies the read-back and rolls back if a step fails. Paired-cab
  settings and unnamed trailing values stay at the unit's defaults and are reported. `.hls`/`.hlb` containers
  remain an offline-demo command.
- Browses the unit's setlists (`state.setlists` / `looking`) and loads a preset from another setlist.
- Keeps Floor look choices and saves `floor-send.json` for the Floor. The Art packs downloader and Send/Apply paths
  use the bundled HX Unbound Floor tools (the `lib/hx-unbound-floor` submodule) and the firmware developer
  file, and report what is missing when it is not available.
- Stores the TONE3000 Publishable Key and exposes it from the Workbench menu.

The offline demo session keeps its in-memory sample preset/library, controller assignments, and Helix/preset-JSON
import/export. It does not run the live IR slot scanner, Levels or the training/optimizer jobs; a TONE3000 selection
is still mirrored into the demo library. The
[manual](guide/manual-en.html#limitations) and [live workflow](FLOOR-WORKFLOW.md#what-the-live-session-still-does-not-do)
spell these out.

## Guides and generated files

- `guide/manual-en.html` and `guide/manual-fr.html` are the source manuals.
- `guide/HX-Edit-Unbound-Manual-EN.pdf` and `guide/HX-Edit-Unbound-Manual-FR.pdf` are generated from those pages.
- The former macOS-only manuals have been folded into the two platform-neutral manuals; one app now runs on both
  systems.
- `screenshots/` is an archive of pictures from earlier builds. They are not used by the current manual and may show
  tools this build does not have. See [screenshots/README.md](screenshots/README.md).

The manuals, this index and the platform guides are updated together with application behaviour.
