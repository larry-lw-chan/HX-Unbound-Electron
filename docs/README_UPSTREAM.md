# Upstream projects and lineage

HX Edit Unbound in this repository is a community fork of the earlier HX Edit Unbound / HX Edit NAM work by Suddl3 and
contributors, now rebuilt as a standalone Electron application. It no longer modifies, starts or injects into Line 6
HX Edit. HX Edit 3.82 is used only as the local source of Line 6's model catalog and, on macOS, of its libusb library.

The old launchers, the patched HX Edit copy, the Frida/native pane layer, the TONE3000 WebView2 driver and the
portable script installers have been removed. This page records where the remaining pieces came from and how the
current app relates to the projects around it.

## Projects this app builds on

| Project | What it contributes | Current relationship |
|---|---|---|
| [HX Unbound Floor](https://github.com/Suddl3/hx-unbound-floor) | Helix Floor firmware with NAM blocks, declared DSP costs, look/art tooling | The firmware is a separate project and is not distributed here. Its Floor look/Art packs tool is the pinned `backend/lib/hx-unbound-floor` git submodule; the app also reads the unit's block declarations and identify reply. |
| [HX Edit Unbound](https://github.com/Suddl3/hx-edit-unbound) | Earlier editor/library workflows and project direction | Predecessor and design source. The Electron app replaces its launcher/injection delivery. |
| [helix-lt-nam](https://github.com/andreidevs/helix-lt-nam) | NAM-to-User-IR converter and Floor/LT tooling | The nine converter files are vendored in `backend/lib/nam/`. The training-fit tools are downloaded separately by `nam_tools.py` when a legacy backend feature asks for them; they are not in the repository. |
| [Neural Amp Modeler](https://github.com/sdatkinson/neural-amp-modeler) | The NAM model format and reference implementation | Used through the converter and, for optional training, the Python packages in `requirements-train.txt`. |
| [hx-stomp-nam-lite](https://github.com/nocaseguy/hx-stomp-nam-lite) | An earlier NAM firmware/editor experiment | Historical reference; the current Floor target uses HX Unbound Floor. |

The live session's User IR operations (list, descriptor, samples, upload, clear, rename) and controller/footswitch
assignment opcodes follow the community reverse-engineering notes in
[crmne/tonepush](https://github.com/crmne/tonepush) (its `PROTOCOL.md` and `hx-usb` command reference). The
`helix_assign.py` codec reads the assignment tables in the preset document, and `ir_wav.py` converts host WAVs to the
unit's 48 kHz mono samples. These are independent implementations in this repository, not vendored code from that
project.

## What is bundled

- `backend/lib/nam/nam2ir.py` packs an A2 Lite NAM model into the WAV payload that the Floor's NAM block reads from a
  User IR slot. The other eight files are its helpers/data and licence.
- `backend/lib/nam/helix-lt-nam-fit/` is a runtime clone made by the optional training-tool download. It is gitignored
  and is not part of a built app unless fetched.
- `frontend/src/renderer/images/` contains the model pictures, capture icon set and focus backgrounds the app uses.
  `backend/art/` is an optional larger art pack added to a bundle with `--with-art`.
- Firmware is never bundled.

## Helix models and identifiers

The app reads HX Edit 3.82's `res` folder: `HelixModelDefs.bin`, `HX_ModelCatalog.bin`, `HelixControls.json` and, for
the USB session, `Helix.sym`. Model IDs in the live edit buffer are positions in `Helix.sym` plus NAM blocks declared
by the firmware's identify reply (`0x4f`).

HX Unbound Floor declares the NAM blocks the app knows:

| Block | Preset/model id |
|---|---|
| NAM A2 Lite | 380 |
| NAM Pedal | 768 |
| NAM Lite 16 | 516 |
| NAM Lite 14 | 572 |

A stock Helix 3.82 catalog reserves some of these IDs for other models. That is why the connected firmware's
declaration and the matching local catalog matter together. The app does not flash firmware and does not make an
unsupported engine compatible by pretending its cost is lower.

The original 380 table used by the first NAM firmware is still useful for debugging:

- NAM A2 Lite parameters: Index (slot 1–128), Drive, Bass, Mid, Treble, Presence, Ch Vol, Polarity.
- The block reads its capture from the selected User IR slot through the converter's WAV payload.

The exact parameter set of each NAM engine is supplied by the firmware declaration and the model definition read
from HX Edit's catalog. The current live session can place amp/preamp/delay/reverb-shaped NAM models; read
[FLOOR-WORKFLOW.md](FLOOR-WORKFLOW.md) for the exact current boundary.

## Upstream history that is no longer current

The previous upstream README described:

- installing a macOS ZIP or Windows EXE that launched a prepared copy of HX Edit;
- Frida, WebView2 and TONE3000 browser components;
- `setup.ps1` / `start.ps1` and `HX_EDIT_SOURCE_DIRECTORY` (Windows launcher);
- `setup-macos.sh` / `start-macos.sh` and asset injection on macOS.

Those instructions no longer apply. The current app is installed from a `.dmg` or NSIS `.exe`, needs the installed
HX Edit 3.82 files but never runs HX Edit, and uses the Electron Workbench for all editing. If an older page or forum
post refers to `HX Edit NAM`, `HX_EDIT_NAM_TRAIN_PYTHON`, `namLayers` or `namPedal`, it describes the retired
injection build; the current settings and features are in the [manual](guide/manual-en.html) and
[AGENTS.md](../AGENTS.md).

## Credits

Thanks to Suddl3 and the HX Unbound community, Andrei Eronin and the helix-lt-nam contributors, nocaseguy, Steven
Atkinson and the Neural Amp Modeler contributors, and everyone who tested the Floor workflows.

**Line 6**, **Helix**, **HX Edit**, and **Helix Floor** are trademarks of Yamaha Guitar Group. No proprietary Line 6
firmware, installers, personal API keys or artwork are distributed in this repository. Modified firmware is taken
from its own project at the user's own risk.
