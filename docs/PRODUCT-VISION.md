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
5. **Offline unless you ask.** The Workbench, catalog loading, demo and tests work without a network. TONE3000
   selection, the optional training-tools download and build tooling are the explicit network paths.
6. **Keep the familiar editor.** A Helix user should recognise the signal chain, the model list, blocks, snapshots,
   bypass and the parameter controls. Layouts rearrange the same page; they are not different editors.

## What is implemented today

| Area | Current state |
|---|---|
| Workbench editing | Three layouts (Workbench, Classic+, Rig on stage); block selection, model picker, add/remove/move, parameters, bypass, Mono/Stereo, a catalog-based DSP display (not the Floor's live meter), tempo, snapshots and routing |
| Live USB | Helix Floor over USB; MessagePort/editor protocol without HX Edit; edit-buffer read/write; confirmed preset Save; unit-change polling; reload from the Floor; undo/redo |
| Setlists | Read the unit's setlist names; show another setlist's preset names without loading; load a preset from any setlist |
| Offline demo | In-memory preset, seeded demo captures/IRs, NAM import and A2 Lite conversion when possible, Helix-container and preset-JSON import/export |
| NAM library and User IR slots | Persistent library; content-id slot verification; list/read/upload/clear; slot-128 preview; Pedal/Light 16/Light 14 version slots |
| Assignments | Controller, travel, MIDI CC, bypass footswitch, label, colour and momentary mode read/edited live |
| Levels | Recorded-guitar or NAM-input scan through USB audio, per-snapshot output-level trims, Apply and Undo |
| Optimization and A/B | Pedal/Light 16/Light 14 jobs after an optional training-tools download; loudness-matched Hear on the PC |
| TONE3000 | Choose-tone page in the system browser; the first compatible A2 model is added to the library |
| Preset name and files | Stored-preset rename after Save; live preset-JSON export/re-import, demo-format live import and `.hlx` export/import via the built-in Python converter; `.hls`/`.hlb` containers stay demo-only |
| Floor look and Art packs | Persistent look settings and `floor-send.json`; Art packs/actions use the bundled HX Unbound Floor tools submodule, firmware developer file and send window |
| Focus view | A second page for the selected block; same session, selection and undo as the Workbench; Editor returns |
| Tuner | Microphone or a PC-visible Helix USB audio input; note/cents display |
| Data | Electron `desktop.json` for the catalog folder, logs, the persistent NAM library, Floor look settings, Levels preferences and the saved TONE3000 Publishable Key |
| Packaging | Bundled Python runtime; macOS `.dmg`; Windows NSIS `.exe`; tag-triggered GitHub Release |

The source of truth for behaviour is the code and its tests. The user-facing summary is in the
[manual](guide/manual-en.html); the live boundary is in [FLOOR-WORKFLOW.md](FLOOR-WORKFLOW.md).

## What is still not wired

- **Helix `.hls`/`.hlb` containers in the live session.** A single `.hlx` preset imports as a verified edit plan
  (its chain, typed values and bypasses; a paired cab's settings and unnamed trailing values stay at defaults), but
  setlist/bundle containers remain offline-demo commands.
- **A physical Art packs send in this validation pass.** The HX Unbound Floor tools are bundled as the
  `lib/hx-unbound-floor` submodule and their stand-in-Floor contract runs in the suite; a real Send/Apply
  still needs the firmware builder's `.live.json` developer file, which is not in the repository.
- **An embedded TONE3000 catalogue/audio preview.** Selection uses TONE3000's own page in the system browser, then
  downloads the first compatible A2 model. There is no in-app tone browser or audition.
- **The full live-session feature set in the offline demo.** The demo still simulates captures/IR slots in memory
  and does not run the live IR scan, Levels or the optimizer/training jobs.

The remaining boundary is intentional documentation, not a suggestion that those pieces are finished.

## Direction

The tools are now wired through the Electron session rather than the retired injection layer. The next work is
evidence and polish:

1. Validate the User IR list/read/upload/clear, assignment and Levels paths on a physical Floor with each supported
   firmware, and record the unit/firmware/app versions with the result.
2. Broaden live model placement and routing coverage. NAM engine add/replace still uses the catalog's parameter
   names; a firmware whose declaration differs needs its own check.
3. Validate the Floor look/art-pack path with the bundled HX Unbound Floor tools (its read-only status has been
   checked on a physical Floor), preserve snapshot/assignment detail in `.hlx` import, and finish `.hls`/`.hlb` containers.
4. Make the TONE3000 flow offer a model choice and an audition, if the site's selection page supports them; keep the
   download explicit.
5. Keep the demo, the live session, the tests and the manual in step; every new command needs a defined behaviour for
   each session, and an honest notice where it is not available.

## Boundaries and evidence

- The target is a Helix Floor with HX Unbound Floor firmware and HX Edit 3.82's local catalog. The code also
  recognises a Helix LT; it is not part of the validated pairing.
- Firmware is a separate community project and is not distributed here. Flashing modified firmware can void a
  warranty.
- Offline tests (522 passed, 23 skipped on the development Mac at this checkout; 66 Node tests) and a fake USB
  editor are not a substitute for listening tests on a real unit. Hardware evidence should be recorded with the unit,
  firmware, app version and exact steps.
- The product does not promise simultaneous HX Edit use: HX Edit holds the USB interface and the app intentionally
  falls back to the demo while it does.
