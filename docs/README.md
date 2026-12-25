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
| Edit the preset that is on the Floor | [Live Workbench workflow](FLOOR-WORKFLOW.md) |
| See what changed in this version | [Changes](CHANGES.md) |
| Understand the product direction | [Product vision](PRODUCT-VISION.md) |
| Know what happened to the older acceleration/level tools | [Optimization and A/B status](OPTIMIZE-AB.md) |
| Build from source or work on the repository | [README](../README.md#build-the-desktop-app-with-npm) · [Frontend guide](../frontend/README.md) · [AGENTS.md](../AGENTS.md) |
| Read the upstream project history | [Upstream projects](README_UPSTREAM.md) |
| Read the French packaging note | [Notes sur le runtime Python](NOTES-portable-runtime-fr.md) |

## What the current build does

- Edits a Helix Floor's live edit buffer over USB when the unit is connected and HX Edit is closed.
- Falls back to an in-memory demo preset when no unit answers or HX Edit holds the USB interface.
- Provides three Workbench layouts, a block picker, parameter editing, bypass, snapshots, tempo, routing changes,
  undo/redo, Focus view, a tuner and a DSP meter.
- In the offline demo session only: a temporary NAM capture library, NAM file import, Helix container and preset-JSON
  import/export, and controller assignments.
- Stores the TONE3000 Publishable Key and exposes it from the Workbench menu.

Some controls that existed in the earlier HX Edit injection build are still visible or still have backend modules,
but are **not wired into this Electron app**: a TONE3000 browser, Level presets, capture optimization, sending art
packs or looks to the Floor, and reading/writing NAM/IR slots while a live unit is connected. The
[manual](guide/manual-en.html#limitations) and [live workflow](FLOOR-WORKFLOW.md#what-the-live-session-does-not-do)
spell these out. Please do not treat a control's presence as proof that its command reaches the hardware.

## Guides and generated files

- `guide/manual-en.html` and `guide/manual-fr.html` are the source manuals.
- `guide/HX-Edit-Unbound-Manual-EN.pdf` and `guide/HX-Edit-Unbound-Manual-FR.pdf` are generated from those pages.
- The former macOS-only manuals have been folded into the two platform-neutral manuals; one app now runs on both
  systems.
- `screenshots/` is an archive of pictures from earlier builds. They are not used by the current manual and may show
  tools this build does not have. See [screenshots/README.md](screenshots/README.md).

The manuals, this index and the platform guides are updated together with application behaviour.
