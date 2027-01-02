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
- **Live look — initially unavailable on this unit.** The capability gate then reported no bridge port; the
  follow-up below added the shared-link bridge and passed on hardware.
- **1. Backup with HX Edit before anything else — not done.** The HX Edit window was not driven.
- **4. TONE3000 embedded view — not run.**
- **5. This record lists everything tried.** “Pass” rows above are device-read, round-trip or dialog checks on
  the connected Floor. Restore parts other than presets and favourites (IRs, settings, setlist names, user
  defaults) were previewed but not written; `.hlb` import and the default import target were not exercised.

### Follow-up from the standalone protocol (2027-01-01, rounds 7–8)

- **Setlist rename — pass on hardware.** The standalone's librarian commands gave the missing operation:
  command `0x03` with `{setlist, name}` renames a setlist (command `0x06` is the preset rename the editor should use
  on the librarian service). `places {what:"renameSetlist", setlist:7, name:"PARITY TEST"}` answered `done`, and
  the reverse call restored “TEMPLATES”. `floor-parity-live-place-port.test.ts` covers the read-back.
- **Whole Global Settings reading — pass on hardware.** Editor command `0x55` decoded the all-settings groups; the
  standalone's settings list supplies 54 stock rows (names, words, defaults, menu writability), and the build's own
  Unbound table supplies 28 more. With the new reader the settings page lists 82 rows in the seven standalone
  groups; the Unbound table alone had shown only 28.
- **Settings restore — pass on hardware.** A new `/tmp/hx-backup-4.hxb` held 54 setting values. Changing “Preset
  Numbering” made the preview report one `write`; `backup restore parts:["settings"]` reported
  “Restored 1 unit.”; the next preview showed 35 unchanged, 19 skipped (`on-the-floor`) and 0 writes. The restore
  writer now accepts boolean settings as well as numbers. `floor-parity-global-settings.test.ts` covers the
  decoder, the stock rows and a stock write.
- **IR restore — unit pass.** `floor-parity-live-backup-ir.test.ts` applies a backed-up IR to a slot, checks the
  upload name/samples and read-back hash, and checks that a slot that changed since planning is skipped. No
  differing IR was written on the connected Floor this round.
- **User-default restore — pass on hardware.** Saving the selected Wah block made a `HD2_WahWeeper` default; the
  new `/tmp/hx-backup-5.hxb` carried it. Forgetting the default made the preview list one `userDefault` write;
  `backup restore parts:["userDefaults"]` reported “Restored 1 unit.” and the values in `model-defaults.json`
  matched the backup. The test default was forgotten afterwards.
- **Restore journal — regression fixed.** A completed journal whose safety-backup content hash matched the next
  restore's safety backup was treated as resumable and the new restore reported “Restored 0 units.” Completed
  journals now get a fresh plan; `floor-parity-restore-job.test.ts` reproduces two different plans under one
  safety hash. On hardware, a presets restore after a completed settings restore then wrote the expected 4
  placeholder presets; a full preview against backup 4 showed 311 presets, 35 settings, 19 skipped settings and 8
  setlist names unchanged, with 0 writes.
- **Live look — pass on hardware.** `FloorLiveService.lookRecord()` builds the store; the worker starts the pinned
  tool with `--input`, `--record` and `--json`. `LiveToolBridge` relays the tool's one-frame multiprocessing
  messages between its Unix socket and host ports `0x10F0–0x10F3` → bridge port `0x03F1` on the app's USB link,
  and `LiveLookCatalog` prepares the HX Edit resource layout the tool's model map reads. On the connected Floor,
  “Turn on live look” reached `upToDate`, changing the Wah block to “Walnut Table” reached `onFloorSaving` and
  then `upToDate`, changing back to “Studio Desk” saved and returned `upToDate` (and left `settings.json`
  byte-identical to its pre-test copy), and `liveLook close` returned `off` and ended the tool. Tests:
  `floor-parity-live-tool-bridge.test.ts`, `floor-parity-live-look-worker.test.ts` and
  `floor-parity-bridge-spike.test.ts`.
- **Still open — split-model `.hlx` tones.** 36 tones in the setlist still require
  `HD2_AppDSPFlowSplitXOver` or `HD2_AppDSPFlowSplitAB`; the live resource catalog carries only
  `HD2_AppDSPFlowSplitY`.
- **Automated only, not on hardware this round:** `.hlb` bundle import and the default first-empty-place import
  target (`test/floor-parity-files-live.test.js`), and restoring an IR.

The manual checklist is otherwise complete for presets, favourites, settings and setlist names. Live look is now
verified on the connected Floor; the round-9 follow-up below resolves the remaining items.

### Follow-up from the standalone protocol (2027-01-01, round 9)

- **Split-model `.hlx` conversion — pass on hardware.** `planHlx`/`planTone` now allow a rebuilt template's
  junction model to follow the tone, and only `toneToPresetBlob` enables that option. A hardware import of
  `BAS:WrkngMandrin` (which wants `HD2_AppDSPFlowSplitXOver`) into `setlist 0 / number 4` reported
  “1 presets imported.” and read back that name and fingerprint; restoring from backup 4 reported
  “Restored 1 unit.” and previewed 0 writes. `floor-parity-tone-blob.test.ts` covers a SplitAB tone and the
  resulting junction model.
- **IR restore — pass on hardware.** Two `.hxb` files held different IR samples for slot 126.
  `backup restore parts:["irs"]` wrote the first (“Restored 1 unit.”), preview then read unchanged; restoring
  the second reported “Restored 1 unit.” and made the first preview list one `write`; restoring the first again
  returned it to unchanged. Clearing slot 127 through `clear` left the slot empty again.
- **`.hlb` bundle export/import — pass on hardware.** `exportBundle` wrote `/tmp/hx-bundle-test.hlb` with the
  eight setlists (128, 128, 4, 8, 0, 0, 0 and 43 presets). A two-preset bundle taken from it imported with
  `scope:"loaded"` and reported “2 presets imported.” with no notes.
- **Default first-empty import target — probed on hardware without a write.** With setlist 3 loaded (valid
  places 0–7), a deliberately unconvertible `.hlx` made the production import path choose target number 8. The
  target was observed through a temporary log, the import reported “Nothing was imported,” and the log was
  removed before the final build.
- **Per-block NAM version selector — UI on hardware.** The Workbench inspector now says “Amp on this block” with
  its Number and a Version row. A temporary `HD2_AmpNAMLite` block at number 1 showed **A2 Lite** active and
  Lite 16, Lite 14, Pedal and Full disabled because none are installed. The temporary block was discarded by
  loading another stored preset and returning. `block-version-view.test.ts` covers the grouping; the
  `useVersion` action remains covered by `live-slot-service.test.ts`.
- **After the user restarted the hung Floor:** the four temporary `New Preset` entries in setlist 2 were gone
  (`places` read them empty), while the rest was unchanged. A full preview against backup 4 now lists exactly
  those four `New Preset` presets as `write`, with 307 other presets, 35 settings, 19 skipped settings and 8
  setlist names unchanged. They were not restored again.
- **Setlist 0 after a full `.hls` round trip:** a later import reported 94 of 128, and after reconnecting the
  Floor all 307 preset fingerprints matched backup 5 exactly (`preview` reports 0 writes). Three preset-list
  labels are shifted: index 69 reads `RABEAAFRO LEAD` instead of `RIFFS AND BEARDS`, index 70 reads
  `RIFFS AND BEARDS` instead of `FELIX MARK IV`, and index 71 reads `FELIX MARK IV` instead of
  `FELIX JAZZ 120`. Writes and renames of those places were answered “could not be confirmed by reading the
  place back,” including after adding the missing NUL to full-length names. The labels survived a Floor power
  cycle and an app relaunch; another retry shifted index 71 too. Preset content itself still matches baseline.
