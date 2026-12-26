# Optimization and A/B

**Status:** wired into the live Electron session. The library's version panel can make a Pedal, Light 16 or Light 14
version, show its progress and cancel it; **Hear** renders and plays a loudness-matched original/version pair on the
PC. The offline demo does not run these jobs.

## What happens in the app

- **Pedal** is offered for captures whose gear is a pedal. `nam_optimize` fits a compact pedal model with
  helix-lt-nam's `nam_pedal.py`.
- **Light 16** and **Light 14** keep the first 16 or 14 of a capture's 23 layers (`nam_light` / `nam_refine.py`). They
  need a Floor firmware with the matching NAM Lite 16/14 block to play.
- The original `.nam` and every version stay together in the library; the original is never overwritten. A job writes
  a temporary result and transfers it into the library only when it finishes successfully.
- The first job offers a one-time download of the training tools: the pinned helix-lt-nam helper scripts and a
  training Python with PyTorch and Neural Amp Modeler (about 1.4 GB installed). Progress uses the same Workbench poll
  channel as Levels; Cancel terminates the child process.
- **Hear** uses the last guitar recorded in Levels, or NAM's input file. `nam_ab_render.py` runs the original and the
  version in the training Python, matches them to the same BS.1770 loudness and lowers both together if either would
  clip. It plays the original then the version on the PC. This is a listening aid, not a measurement of accuracy.
- The status line reports the fit error (for example an ESR) where one exists. That number is not a perceptual
  accuracy percentage.

## Where things live

| Piece | Path |
|---|---|
| Optimizer and light trainer | `lib/legacy/src/nam_optimize.py`, `nam_light.py` |
| A/B render and player | `lib/legacy/src/nam_ab.py`, `nam_ab_render.py` |
| Training-tool download | `lib/legacy/src/nam_tools.py` + `lib/legacy/requirements-train.txt` |
| Live job/status wiring | `lib/legacy/src/library_backend.py` |
| Versions in the library | `lib/legacy/src/nam_library.py` |
| Version slots on the Floor | `lib/legacy/src/live_slots.py` |

The training tools live in `<HX Edit NAM>/train-venv` and the helper checkout beside the converter. The app mounts
those under `~/Library/Application Support/HX Edit NAM/` on macOS and `%LOCALAPPDATA%\HX Edit NAM\` on Windows.
`HX_EDIT_NAM_TRAIN_PYTHON` can point at a training Python that is already installed.

## Boundaries and evidence

- The optimizer and A/B code is wired and covered by offline tests, but the heavy packages are downloaded only on
  first use. A machine where those pinned packages cannot be installed (or a training Python without `torch`) gets a
  clear job error; the rest of the app still starts.
- A/B playback is on the PC. Sending the two versions through the Floor's own amp and cab is not built.
- The live session does not silently swap a block's engine: the version's block model and its capture slot are set
  together and the change is an edit-buffer edit. The Pedal/Light block has to be declared by the connected firmware.
- The offline demo has no optimizer/training jobs and does not expose the live version slots.
- Hardware listening evidence is still required for each firmware pairing. The tests use a fake unit and a fake
  renderer, not a microphone or a real Floor.

See [FLOOR-WORKFLOW.md](FLOOR-WORKFLOW.md) for the live actions and the [user manual](guide/manual-en.html) for the
user-facing steps.
