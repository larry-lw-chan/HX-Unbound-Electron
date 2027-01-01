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

A Helix Floor was connected over USB and the app opened a live session. Checks below ran against that Floor
(setlist 0). What was and was not verified on real hardware:

- **Live connection and state read — pass.** `window.hxApi.liveStatus()` reported `live: true`, `model:
"Helix Floor"`, and the Workbench showed the preset’s chain, blocks and parameters. The app reconnected after
  each relaunch.
- **Downloaded real-gear pictures — pass (editor display only).** The boot catalog used the
  `/assets/realgear/...` pictures and real gear names, and the Workbench rendered them.
- **Look change keeps the gear choice — pass.** A look change saved `settings.json` with its `floorLook` keys
  added and `showGearAs`, `realNames` and `realGearArt` still present.
- **Stored places — pass.** `places {what:"read", setlist:0}` returned 128 valid places; copy/paste, Save As and
  rename are wired. A copied preset pasted over setlist 0 number 3 read back correctly; after a failed restore it
  was put back byte-identically from the retained original content (fingerprint `4c955b67…`, “German Xtra Red”).
  Later successful restores rebuilt places 3 and 4 from the backup tone (fingerprints below).
- **Preset files — export and `.hlx` import pass.** `files {what:"exportPreset"}` wrote a 4,696-byte `.hlx`
  (“Essex A30”) and `files {what:"exportSetlist"}` wrote 73,836 bytes / 128 presets in ~43 s.
  `files {what:"importPresets", paths:[that .hlx], to:{setlist:0, number:4}}` took ~2 s and reported “1 presets
  imported.”; the place read back as “Essex A30” (7,441 bytes). A following presets restore put setlist 0 number 4
  back to “US Deluxe Nrm”. `.hls`/`.hlb` import and the default first-empty-place target were not exercised.
- **Preset files — `.hls` import attempted, partial.** Exporting the loaded setlist again wrote 73,845 bytes and
  importing it back reported “90 presets imported.”; 38 were left out because the tone converter refused them
  (e.g. `EV Panama Blue` / `EV Panama Red`: a Delay value of -2e-05 is outside 0.0..0.05 after float round-trip;
  `BAS:WrkngMandrin`: the file wants `HD2_AppDSPFlowSplitXOv…`). 32 places then differed from the fresh backup.
  Restoring from `/tmp/hx-backup-3.hxb` first failed because the rebuilt preset missed the tone’s global tempo
  (want 87.17, read 120); after copying the global tempo the restore reported “Restored 32 units.” and the next
  preview showed all 311 presets unchanged. After adding a tiny float tolerance to the `.hlx` plan and rounding
  float noise to five significant digits for tone comparison, a second import of the same file reported “92 presets
  imported.” and left 36 out, all because the tone wants a different split model (`HD2_AppDSPFlowSplitXOver` /
  `HD2_AppDSPFlowSplitAB` vs the chain’s `HD2_AppDSPFlowSplitY`). Six places then differed; the first restore attempt
  stopped on “EMPTY GARBAGE” at a float-rounding difference, and after the rounding change the restore reported
  “Restored 4 units.” and the next preview again showed all 311 presets unchanged. `.hlb` import and the default
  first-empty-place target remain unexercised.
- **Whole-Floor backup — create pass.** `backup {what:"create", path:…}` created a 128,525-byte `.hxb` in ~25 s:
  “Backup saved: 311 presets, 1 IRs, 0 favourites, 0 damaged kept.” when the Favorites view was empty. The backup
  carries presets, IRs, named settings, live Favorites and the PC’s model defaults.
- **Restore — pass for presets.** After copying over setlist 0 / preset 3, and later importing over setlist 0 /
  preset 4, `backup {what:"restore", parts:["presets"]}` reported “Restored 1 unit.” and “Restored 2 units.”
  The journal ended `complete` with each unit `confirmed`. “German Xtra Red” read back at 8,348 bytes with
  fingerprint `50415d6c…`, and “US Deluxe Nrm” at 7,474 bytes with fingerprint `6e85c490…` — the tones are equal
  to the backup because the blobs were rebuilt through the importer, so their byte fingerprints differ from the
  original blobs. Getting there needed fixes for paired-cab values, split/join topology, and snapshot
  metadata/block states. A failed check puts the previous place content back (exercised on the Floor).
- **Restore preview — pass.** `backup {what:"preview", path:…, parts:["presets"]}` returned a `restorePreview`
  message; the mounted dialog showed “Restore backup”, the part checkbox and the differing unit “German Xtra Red —
  will change”. Cancel closed it without writing. A full `preview` across all parts showed 28 named settings all
  `skipped` (`unknown` — they are display/UI settings outside the restorable table), 1 IR unchanged, 8 setlist
  names unchanged and 2 presets to write.
- **Restore fingerprints — fixed and idempotent.** Preset restores now compare a canonical tone hash instead of the
  raw blob hash. A fresh backup (`/tmp/hx-backup-2.hxb`, 128,077 bytes, same 311 presets) previewed as 311
  presets unchanged / 0 write; after copying another preset over setlist 0 number 4 the preview showed 1 write
  (“US Deluxe Nrm”), the restore reported “Restored 1 unit.”, and a following preview showed 311 unchanged /
  0 write again. Backups made before this change (`/tmp/hx-backup-1.hxb`) carry raw-blob fingerprints and still
  compare presets as changed.
- **Favourites — pass (live Favorites).** After `favourites {what:"import"}` created a favourite, a fresh backup
  reported “311 presets, 1 IRs, 1 favourites, 0 damaged kept.” and its preview showed the favourite unchanged.
  Deleting it made the preview list it as a `write`; `backup {what:"restore", parts:["favourites"]}` reported
  “Restored 1 unit.” and the Favorites view showed it again. Adding a second favourite made the preview list 2
  removals + 1 write; the restore reported “Restored 3 units.” and only the backup’s favourite remained. The test
  favourite was removed afterwards.
- **PC model defaults — wiring pass.** `defaults {what:"list"}` answered “There are no saved model defaults.”
  (it previously refused with “not available in this session”). The store is now the session’s defaults port and
  is part of backups; no default was saved on hardware.
- **Live look — wired, unavailable on this unit.** `liveLook {what:"enable"}` emitted `status:"unavailable"`,
  `bridge:"no-bridge-port"` with the capability reason; `liveLook {what:"close"}` returned `off`. This Floor
  reports no bridge port, so no live look change was run; no renderer control enables it yet.
- **1. Backup with HX Edit before anything else — not done.** The HX Edit window was not driven.
- **4. TONE3000 embedded view — not run.**
- **5. This record lists everything tried.** “Pass” rows above are device-read, round-trip or dialog checks on
  the connected Floor. Restore parts other than presets and favourites (IRs, settings, setlist names, user
  defaults) were previewed but not written; `.hlb` import and the default import target were not exercised.

### Remaining-gap review (2027-01-01)

- **Setlist rename — no protocol found.** The editor has `setlistNames()` but no setlist-write command; the wire
  specs and the standalone reference show only preset rename. `LivePresetPlacePort.renameSetlist` therefore returns
  false and the place service does not confirm a rename.
- **Settings restore — nothing writable exposed.** The settings reading returns only the 28 `shown` settings
  (0xCC–0xEB display/UI preferences). The restore preview lists all 28 as `skipped` / `unknown` because none are in
  `RESTORED_SETTINGS` (the Global EQ / menu numbers the standalone table lists are not in this reading).
- **IR slot install — blocked in the live library.** `LiveLibraryService.importIr` says installing an IR in a Floor
  slot is not available in this live session; the restore preview shows the one IR unchanged, so no differing IR
  could be produced for a restore test.
- **Split-model `.hlx` tones — catalog gap.** 36 of the setlist’s tones want `HD2_AppDSPFlowSplitXOver` or
  `HD2_AppDSPFlowSplitAB`; the live resource catalog only carries `HD2_AppDSPFlowSplitY`.
- **Live look enable — record builder missing.** `LiveLookService` takes a `LookContent` look store; the renderer has
  no producer for that store and no enable control. The worker stack and capability gate are wired and tested.
- **`.hlb` bundle import / default empty-place target — not run.**

The manual checklist remains incomplete: restore IRs/settings/setlist names/user defaults on hardware, import
`.hlb` or the default target, and run live look on a unit with the bridge port.
