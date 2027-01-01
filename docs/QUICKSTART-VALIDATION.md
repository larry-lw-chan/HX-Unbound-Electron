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

These scenario checks are covered by the automated suites only.

## Manual real-Floor checklist — attempted 2027-01-01, in progress

A Helix Floor was connected over USB and the app opened a live session. Later checks ran against the same Floor
(setlist 0; the loaded preset was “US Double Nrm”). What was and was not verified:

- **Live connection and state read — pass.** `window.hxApi.liveStatus()` reported `live: true`, `model:
"Helix Floor"`, and the Workbench showed the preset's chain, blocks and parameters. The app was relaunched
  several times during the session and reconnected each time.
- **Downloaded real-gear pictures — pass (editor display only).** After the look-change settings loss was fixed,
  the boot catalog used the `/assets/realgear/...` pictures and real gear names, and the Workbench rendered them.
- **Look change keeps the gear choice — pass.** A look change saved `settings.json` with its `floorLook` keys
  added and `showGearAs`, `realNames` and `realGearArt` still present.
- **Stored places — pass.** `places {what:"read", setlist:0}` returned 128 valid places. A copied preset was
  pasted over setlist 0 number 3 and read back; the place was later put back byte-identically from the retained
  original content (fingerprint `4c955b67…`, “German Xtra Red”).
- **Preset files — export and `.hlx` import pass.** `files {what:"exportPreset"}` wrote a 4,696-byte `.hlx`
  (“Essex A30”) and `files {what:"exportSetlist"}` wrote 73,836 bytes / 128 presets in ~43 s.
  `files {what:"importPresets", paths:[the .hlx], to:{setlist:0, number:4}}` took ~2 s and reported “1 presets
  imported.”; the place read back as “Essex A30” (7,441 bytes). A following presets restore put setlist 0 number 4
  back to “US Deluxe Nrm”. `.hls`/`.hlb` import and the “empty place” default target were not exercised.
- **Whole-Floor backup — create pass.** `backup {what:"create", path:…}` created a 128,525-byte
  `.hxb` in ~25 s: “Backup saved: 311 presets, 1 IRs, 0 favourites, 0 damaged kept.” The backup carries presets,
  IRs and named settings only (favourites and user defaults are not included yet).
- **Restore — pass for presets.** After copying over setlist 0 / preset 3 with another preset, and later importing
  over setlist 0 / preset 4, `backup {what:"restore", parts:["presets"]}` reported “Restored 1 unit.” and
  “Restored 2 units.” respectively. The journal ended `complete`
  with the unit `confirmed`, and the place read back as “German Xtra Red” (fingerprint `50415d6c…`, 8,348 bytes;
  the tone was rebuilt through the importer so the bytes differ from the original 7,846-byte blob). Getting there
  needed fixes for paired-cab values, split/join topology and snapshot metadata/block states; a failed check puts
  the previous place content back (also exercised on the hardware). Not every restore part was tested: IRs,
  settings, favourites and setlist names were not written by this run.
- **1. Backup with HX Edit before anything else — not done.** The HX Edit window was not driven.
- **3. Live look — not available for this unit.** The Floor reading reports `connection.live: false` (no bridge
  port), and the live-look services still have no caller in the live worker.
- **4. TONE3000 embedded view — not run.**
- **5. This record lists everything tried.** The “passed” rows above are device reads or output-file checks; no
  successful restore is claimed. The manual checklist remains incomplete.

The manual checklist remains incomplete: hardware validation is blocked on finishing restore (topology-preserving
tone → preset conversion) and on a unit with a bridge port for live look. No other item is claimed as verified on
hardware.
