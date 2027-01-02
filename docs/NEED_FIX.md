# NEED_FIX — stale preset-list labels after the full `.hls` round trip

**Status:** open; hardware baseline is not fully restored.
**Recorded:** 2027-01-01, after the connected Helix Floor was power-cycled and the app was reconnected.

## Failed task

The four remaining parity items were implemented and tested:

1. split-model `.hlx` conversion (SplitAB / SplitXOver);
2. IR restore on hardware;
3. `.hlb` bundle export/import and the default first-empty target probe;
4. the per-block NAM Version selector UI.

The outstanding failure is the last part of the task: **leave the Floor's preset list at its baseline after
the bulk `.hls` import test.**

All **307 preset content fingerprints match `/tmp/hx-backup-5.hxb`** (`backup preview parts:["presets"]`
reports 0 writes), so the preset contents themselves are restored. The Floor's preset-name list is not.

## Current mismatch

`places {what:"read", setlist:0}` returns these labels (0-based indices):

| Index | Expected from `/tmp/hx-setlist-2.hls` and backup 5 | Floor currently returns      |
| ----: | -------------------------------------------------- | ---------------------------- |
|    68 | `RABEAAFRO LEAD`                                   | `RABEAAFRO LEAD` (correct)   |
|    69 | `RIFFS AND BEARDS`                                 | `RABEAAFRO LEAD`             |
|    70 | `FELIX MARK IV`                                    | `RIFFS AND BEARDS`           |
|    71 | `FELIX JAZZ 120`                                   | `FELIX MARK IV`              |
|    72 | `FELIX DELUXE MOD`                                 | `FELIX DELUXE MOD` (correct) |

The rest of setlist 0 matches the source names. The values come from the Floor's own numbered preset-list
reply, not from a renderer parse: a raw reply probe showed keys 69–71 carrying the wrong strings with the
usual NUL terminator. The app was relaunched and the Floor was power-cycled after the mismatch appeared;
neither changed the labels.

## What was tried

- Loaded preset 69: the edit buffer reported `RIFFS AND BEARDS` (the correct name), while the list still
  returned `RABEAAFRO LEAD`.
- Saving the loaded preset wrote a `1 write` change to the preview; restoring the preset from backup 5 put
  the content back (preview 0 writes) but did not repair the list labels.
- `places {what:"rename", ...}` for index 69/70 reached the service, but it answered “The rename could not
  be confirmed by reading the place back.”
- `files {what:"importPresets"}` with the correct source preset targeted at index 69 answered “Nothing was
  imported.” (`notes: []`); one retry shifted index 71 too.
- Added the missing NUL terminator for full-length names in `asciiField` (the reference sends a NUL after
  names even at 16 characters) and covered it with a unit test. It did not repair the existing labels.
- Relaunched the app and power-cycled/reconnected the Floor. The list remained wrong.

The raw reply probe was removed from the final build. No temporary logging or probe code remains.

## Relevant code

- `src/domain/backend/usb/names.ts` — `asciiField`, now always reserves a trailing NUL.
- `src/domain/backend/usb/editor.ts` — `renamePreset`, `presetNames` (preset-list read).
- `src/domain/backend/usb/editorPresets.ts` — parses the numbered preset-list reply.
- `src/main/services/floor/UsbPlaceDevice.ts` — `writePreset` uses librarian write with `K_NAME`.
- `src/main/services/floor/LivePresetFilePort.ts` — `writePlace`; its read-back compares `after.name`.
- `src/main/services/floor/LivePresetPlacePort.ts` / `FloorPlaceProtocol.ts` — place read/write/rename
  and the read-back confirmation.

## Baseline and artifacts

- Content baseline: `/tmp/hx-backup-5.hxb` (307 presets; matches current preset fingerprints; the only
  preview difference is the user default intentionally left forgotten).
- Temporary restore artifacts were removed from `~/Library/Application Support/HX Edit NAM`.
- IR slot 127 (0-based 126) was cleared after the IR restore test.
- Relevant docs: `docs/CHANGES.md`, `docs/QUICKSTART-VALIDATION.md`.

## Suggested next step

Investigate the Floor's preset-name list update path itself rather than the editor's content writes: check
the write/rename acknowledgements and whether the list is refreshed by another command or only after a
user action in HX Edit. The open question is why the Floor accepts/rewrites preset content and reports
the correct name from the edit buffer while its numbered list keeps the shifted entries for indices
69–71. Do not rerun the bulk `.hls` import until that is understood.
