# Quickstart validation record (001-standalone-feature-parity)

Date: 2027-01-01. This records the run of the `quickstart.md` automated scenarios against the simulated Floor and
the state of the manual real-Floor checklist. Commands used: `npm run typecheck`, `npm run lint`,
`npm run format:check`, `npm run audit:shape`, `npm run test:unit`, `npm test`, `npm run build`, `npm run knip`.

## Automated scenarios — passed

| Quickstart scenario                                                                                                                   | Evidence (tests)                                                                                                                                                                                                                                                                                                                                       | Result |
| ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| Slice 0 — malformed worker requests refused; guarded place write; job progress/stop/journal                                           | `firmwareWorkerProtocol`, `floor-parity-protocol`, `floor-parity-job-view`, `floor-parity-job-ipc`, `floor-parity-job.test.js` (stop between units, journal)                                                                                                                                                                                           | pass   |
| Story 1 — backup/restore `.hxb`, preview, cancel, resume, damaged, extract                                                            | `floor-parity-hxb`, `floor-parity-hxb-container`, `floor-parity-backup-*`, `floor-parity-restore-*`, `floor-parity-extract`, `floor-parity-damaged`, `floor-parity-storage`, `floor-parity-restore-resume.test.js`, `floor-parity-backup.test.js`                                                                                                      | pass   |
| Story 2 — stored places: save as, copy, move, rename, overwrite, damaged rules                                                        | `floor-parity-preset-place-service`, `floor-parity-place-order`, `floor-parity-place-protocol`, `floor-parity-write-guard`, `floor-parity-removal-guard.test.js`, `floor-parity-places.test.js`, `floor-parity-restore-resume.test.js`                                                                                                                 | pass   |
| Story 3 — editing: families, block clipboard, snapshot clipboard, snapshot colour, multi-select, defaults, tempo/preset ends, routing | `floor-parity-block-families`, `floor-parity-clipboard`, `floor-parity-snapshot-clipboard`, `floor-parity-us3-controls`, `floor-parity-user-defaults`, `floor-parity-tempo-ends`, `floor-parity-several`, `firmwareSnapshotAmps`, `floor-firmware-snapshot-amps.test.js`                                                                               | pass   |
| Story 4 — whole-library dependency guards (numbers, slots, hashes, unreadable, fingerprint)                                           | `floor-parity-dependency-guard.test.js`, `floor-parity-removal-guard.test.js`, `firmwareCaptureRemoval`, `floor-parity-preset-index`, `floor-parity-preset-refs`, `floor-parity-preset-usage-dialog`                                                                                                                                                   | pass   |
| Story 5 — Command Center, Favorites, Global EQ, favourites files, settings backup                                                     | `floor-parity-command-center`, `floor-parity-command-wire`, `floor-parity-favourites`, `floor-parity-favourites-*`, `floor-parity-favourites-dialogs`, `floor-parity-geq`, `floor-parity-geq-settings`, `floor-parity-restorable-settings`                                                                                                             | pass   |
| Story 6 — setlist/bundle files, other devices, `.pgp` refusal, file jobs                                                              | `floor-parity-setlist-files`, `floor-parity-other-devices`, `floor-parity-files-live.test.js`, `floor-parity-snapshot-files`-related tests, `library.test.js`, `menu.test.js`                                                                                                                                                                          | pass   |
| Story 7 — one amp, one number: send versions, partial send, foreign amp, legacy migration, preset refusals                            | `floor-parity-amp-number`, `floor-parity-amp-migration`, `floor-parity-amp-view`, `floor-parity-amp-send.test.js`                                                                                                                                                                                                                                      | pass   |
| Story 8 — live look, TONE3000 view, pictures without `.live.json`, real gear names, updates                                           | `floor-parity-look-live`, `floor-parity-live-look-service`, `floor-parity-live-look-ui`, `floor-parity-bridge-spike`, `floor-parity-tone-view`, `floor-parity-tone-view-panel`, `floor-parity-look-inputs`, `floor-parity-gear-names`, `floor-parity-updates`, `floor-parity-update-dialog`, `floor-parity-security-review`, `floor-parity-tone-codec` | pass   |
| Polish — job responsiveness, progress cadence, live-look change latency, security                                                     | `floor-parity-job.test.js` (3 performance cases), `floor-parity-security-review`                                                                                                                                                                                                                                                                       | pass   |

These scenario checks are covered by the automated suites only. No manual hardware run is included.

## Manual real-Floor checklist — not run

No Helix Floor (or HX Edit) hardware was available for this validation pass, so none of the manual checklist items
were executed and **no hardware verification is claimed**:

1. Backup with HX Edit before anything else — **not run** (no hardware).
2. Re-run deterministic write scenarios on hardware (backup → change → restore; Save As/copy/move; capture/IR removal
   guard; `.hls`/`.hlb` round trip; capture numbering send/partial send) — **not run** (no hardware).
3. Live look on bridge-capable firmware: change a look, confirm it appears without Save/Apply, confirm the chip and
   the restart behaviour, record the measured latency — **not run** (no hardware). The latency measured here is the
   in-process change latency only (see `floor-parity-job.test.js`); it is not a hardware figure.
4. TONE3000 embedded view on hardware: embed, pick a tone, preview; confirm navigation stays in allowed origins —
   **not run** (no hardware).
5. Record what was tried on hardware and what was only proven on the simulator — this record: all automated entries
   are simulator/in-process evidence; no item was tried on hardware.

Anything marked "passed" above is evidence about the simulated Floor, not a statement about a physical unit.
