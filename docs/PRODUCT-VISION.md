# HX Edit Unbound — product vision and current status

HX Edit Unbound is the standalone desktop companion for the Line 6 Helix Floor running
[HX Unbound Floor](https://github.com/Suddl3/hx-unbound-floor) firmware. Its purpose is to make the Floor feel like a
local, focused editing instrument: choose a model or a NAM capture, hear and shape it on the unit, and keep or save it
deliberately. It is not a replacement for Line 6 HX Edit as a brand product and it is not affiliated with Line 6 or
Yamaha Guitar Group.

The project is now **one Electron desktop app** on macOS and Windows. The old script launchers, the patched local copy
of HX Edit and all injection/native-platform code are retired. HX Edit 3.82 supplies local model data only.

## Product principles

1. **The unit is the source of truth for live editing.** With a Helix connected, show the preset that is on the
   Floor and write edits to its edit buffer. A stored preset changes only through a confirmed Save (in this build,
   the Presets view's Save; the top-bar button exports JSON).
2. **The app must be honest when it is not live.** With no unit, or when HX Edit holds the USB interface, run a
   clearly labelled in-memory demo instead of pretending to edit hardware.
3. **An edit is not a save.** Parameter and chain edits, recall and undo are separate from the flash write. Save
   remains a deliberate, confirming action.
4. **One codebase on both desktops.** Electron supplies the window and menus; Python supplies the catalog, session and
   protocol work. The packaged app carries its own Python runtime and needs no Python, Node or browser.
5. **Offline by default.** The app, catalog loading, demo and tests work without a network. The current Electron app
   offers no network feature (it does not browse TONE3000); build tooling may download dependencies.
6. **Keep the familiar editor.** A Helix user should recognise the signal chain, the model list, blocks, snapshots,
   bypass and the parameter controls. Layouts rearrange the same page; they are not different editors.

## What is implemented today

| Area | Current state |
|---|---|
| Workbench editing | Three layouts (Workbench, Classic+, Rig on stage); block selection, model picker, add/remove/move, parameters, bypass, Mono/Stereo, a catalog-based DSP display (not the Floor's live meter), tempo, snapshots and routing |
| Live USB | Helix Floor over USB; MessagePort/editor protocol without HX Edit; edit-buffer read/write; confirmed preset Save; unit-change polling; reload from the Floor; undo/redo |
| Offline demo | In-memory preset, seeded demo captures/IRs, NAM import and A2 Lite conversion when possible, Helix-container and preset-JSON import/export |
| Focus view | A second page for the selected block; same session, selection and undo as the Workbench; Editor returns |
| Tuner | Microphone or a PC-visible Helix USB audio input; note/cents display |
| Data | Electron `desktop.json` for the catalog folder, logs, and the saved TONE3000 Publishable Key |
| Packaging | Bundled Python runtime; macOS `.dmg`; Windows NSIS `.exe`; tag-triggered GitHub Release |

The source of truth for behaviour is the code and its tests. The user-facing summary is in the
[manual](guide/manual-en.html); the live boundary is in [FLOOR-WORKFLOW.md](FLOOR-WORKFLOW.md).

## What is not wired into the Electron app yet

The older HX Edit-injection product had a larger feature set. Several backend modules and some page controls remain,
but there is no complete path from the Electron session to them. They should not be described or shown as working:

- **TONE3000 browsing, preview and installation.** The Publishable Key can still be saved/removed, but no TONE3000
  browser is part of this build.
- **Level presets.** The measurement/apply modules exist and are tested, but the live and demo sessions do not offer
  the workflow.
- **Optimization and A/B listening.** Fitters and A/B rendering modules exist in `backend/src/`; no UI path in this
  app calls them. See [OPTIMIZE-AB.md](OPTIMIZE-AB.md).
- **NAM/IR management on the live session.** The live Workbench does not read or write the Floor's User IR slots or
  capture library. The demo has an in-memory library only.
- **Controller/footswitch assignments on the live session.**
- **Floor look/art-pack save, apply and send.** Look changes can be previewed in the session; applying files to the
  Floor is not implemented.
- **Persisting a settings/library folder in the Electron app.** Demo state is per-run; only the catalog choice and the
  TONE3000 key are stored.

This boundary is intentional documentation, not a suggestion that the remaining pieces are finished.

## Direction

The next work should bring the useful older tools back through the Electron session rather than re-enabling the
retired injection layer:

1. Make the NAM library and slot verification work against a live Floor, with the same safety rules as the legacy
   build (content verification, preview slot 128, clear protection and explicit permanent installation).
2. Restore Level presets and optimization behind clear, reversible actions and accurate quality descriptions.
3. Restore TONE3000 browsing with the saved key, explicit preview/keep/install actions and a visible target block.
4. Broaden live model placement and routing coverage, with hardware evidence for each Helix model/firmware pairing.
5. Keep the demo, the live session and the tests in step with the user manual; every new command should have a
   defined behaviour for both sessions.

## Boundaries and evidence

- The target is a Helix Floor with HX Unbound Floor firmware and HX Edit 3.82's local catalog. The code also
  recognises a Helix LT; it is not part of the validated pairing.
- Firmware is a separate community project and is not distributed here. Flashing modified firmware can void a
  warranty.
- Offline tests (399 passed, 23 skipped on the development Mac at this checkout; 53 frontend tests) and a fake USB
  editor are not a substitute for listening tests on a real unit. Hardware evidence should be recorded with the unit,
  firmware, app version and exact steps.
- The product does not promise simultaneous HX Edit use: HX Edit holds the USB interface and the app intentionally
  falls back to the demo while it does.
