# Optimization and A/B — current status

**Status:** the backend pieces exist in `backend/src/`, but the Electron app does not expose a working Optimize or
A/B workflow today. The demo session reports optimization as unavailable and the live session has no command path to
the optimizer or renderer. The old library page still contains some labels from the experimental build; treat them as
unfinished UI, not as a feature of this release.

This page records what is present so the next implementation does not have to rediscover it.

## What the code already contains

- `nam_light.py` can train a lighter A2 Lite from a capture's larger model by keeping the first N layers (16 or 14 are
  the named targets). It calls helix-lt-nam's refinement tools. Training needs a Python with `torch` and
  `neural-amp-modeler`; `requirements-train.txt` lists those training packages.
- `nam_optimize.py` can fit a pedal model with helix-lt-nam's `nam_pedal.py`. The result is a version kept beside the
  original in the library layout; the original is never overwritten.
- `nam_ab.py` and `nam_ab_render.py` render an original capture and a pedal version for playback on the PC, with a
  loudness match. Renders are cached on the machine. This is a listening aid, not a measurement of the model's
  accuracy.
- `nam_tools.py` knows how to fetch the pinned helper scripts and a training Python. Nothing in the Electron session
  currently invokes that download.
- The floor firmware modules understand the NAM Pedal and NAM Lite 16/14 block identifiers and their DSP costs.
  Whether those blocks are offered still depends on what the connected firmware declares.

The backend tests cover parts of these modules. They do not establish that the workflow is reachable from the app.

## What would have to be true to ship it

A usable version needs all of the following, in the app's own session layer:

1. A library row that keeps an original and its versions together, with the original always retained.
2. An explicit **Optimize** action with progress and cancel, allowed only when the capture's gear type and the
   connected firmware support the result. An unsupported engine is a refusal, not a silent fallback.
3. A per-block switch that changes the block model **and** its capture/slot together. A NAM Pedal file in a NAM A2
   Lite block, or the reverse, would be silent; the switch must be undoable and it changes the preset only, not the
   stored Floor preset.
4. Honest quality information. An ESR or fit error is not a perceptual accuracy percentage. A level-matched listening
   comparison on the PC is useful; A/B through the Floor's own amp and cab is a separate, currently unbuilt feature.
5. A way to install a version into a permanent slot with the same verification, preview-slot and clear-protection
   rules as ordinary captures.
6. Documentation and tests for both the offline demo and the live session.

## Design notes for a future A/B

- Compare at matched loudness (the existing Level measurement code uses BS.1770 loudness) and lower both signals
  together if either would clip.
- Play only on the PC's chosen output; never assume the PC's default output is not the Helix.
- Keep a cache keyed by the source capture, version, guitar/test signal and renderer revision; deleting a version
  should invalidate its cache.
- Rendering runs in the training Python because the editor runtime does not ship numpy/sounddevice/torch. That process
  must be treated as optional: the editor must still start and use the rest of the app without it.
- Never route an A/B measurement to the amp silently. A future "through the Floor" comparison would have to reuse the
  Level page's explicit routing and restore behaviour.

See [PRODUCT-VISION.md](PRODUCT-VISION.md) for the product boundary and the [user manual](guide/manual-en.html) for
what is actually available today.
