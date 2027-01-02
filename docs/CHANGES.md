# Changes

This changelog describes the behaviour of the Electron desktop app in this repository. Earlier releases were
script-based macOS/Windows launchers; those are retired and their old manuals are no longer shipped.

## Whole-Floor settings, setlist rename and the live-look store

- **Setlist rename is wired through the editor protocol.** The standalone editor's librarian command 3 renames a
  setlist; the preset rename is librarian command 6. The USB editor now sends those commands on the librarian
  service, the live stored-place port reads the setlists back to confirm the name, and the existing `places`
  `renameSetlist` action reaches it. On the connected Floor, setlist 7 was renamed from “TEMPLATES” to
  “PARITY TEST” and back, each action answered `done`.
- **The Floor settings page reads the whole Global Settings table.** Editor command 0x55 (read all settings) is
  decoded into groups, and the standalone's `floor_settings_list.json` supplies names, words, defaults and the
  writable-menu flags. The 54 stock rows are merged with the build's own Unbound settings table (28 rows on the
  connected Floor, 82 rows in all). Writable Global Settings use editor commands 0x18/0x19, including boolean rows,
  and the restore path now writes both number and boolean setting values.
- **The settings page uses the standalone arrangement:** a group tab list with the changed count beside each group,
  and the selected group's pages in a two-column panel. The backup files action is named “Back up Unbound…” and the
  restore action “Restore Unbound…”.
- **Hardware settings restore passed.** A fresh backup (`/tmp/hx-backup-4.hxb`) held 54 setting values. Changing
  “Preset Numbering” on the Floor made the preview list one `write`; `backup restore parts:["settings"]` reported
  “Restored 1 unit.” and the next preview showed 0 writes (35 unchanged, 19 skipped as “on-the-floor”).
- **User-default restore passed on hardware.** The Wah block's values were saved as a default for `HD2_WahWeeper`
  (`defaults {what:"save"}`); a new `/tmp/hx-backup-5.hxb` carried it. Forget removed the local default, the
  preview listed one `userDefault` write, and `backup restore parts:["userDefaults"]` reported “Restored 1 unit.”;
  the stored values matched the backup. The temporary default was forgotten afterwards.
- **A completed restore journal no longer hijacks the next restore.** When two restores from the same Floor state
  produced the same safety-backup content hash, `runRestoreJob` reused the previous completed journal and reported
  “Restored 0 units.” A completed journal now gets a fresh plan; a regression test covers two different plans under
  one safety hash. On the Floor, a presets restore after a completed settings restore wrote the expected 4 units.
- **IR restore passed on hardware.** Two crafted `.hxb` files carried different IRs at slot 126. Restoring the
  first reported “Restored 1 unit.” and its preview read unchanged. Restoring the second reported “Restored
  1 unit.”, made the first backup list a `write`, and restoring the first again made it unchanged once more.
  Clearing slot 127 through `clear` left the slot empty. `floor-parity-live-backup-ir.test.ts` still covers
  upload, read-back and the changed-slot skip.
- **The live-look stack now runs on the connected Floor.** `FloorLiveService.lookRecord()` produces the store
  record; the worker writes it to the staging path and starts `floor_look.py live` with `--input`, `--record` and
  `--json`. `LiveToolBridge.ts` opens the tool's socket and relays its transport frames on host ports
  `0x10F0–0x10F3` to bridge port `0x03F1` through the editor's shared USB port; `LiveLookCatalog.ts` supplies the
  HX Edit resource layout the tool asks for while building its model-picture map. A `look` change queues a
  live-look change after the settings are saved, and the Workbench Floor look page has a “Turn on live look”
  control.
  - **Hardware pass:** enabling read the look to `upToDate`; changing the Wah block's scene to “Walnut Table”
    reached `onFloorSaving` and then `upToDate`; changing it back to “Studio Desk” also saved and returned
    `upToDate`, leaving the app's `settings.json` identical to its pre-test copy. `liveLook {what:"close"}`
    returned `off` and stopped the worker.

## Live preset files (.hlx, .hls, .hlb)

- The live worker now answers the `files` parity family through `PresetFileService`: the preset-file port is built
  over the stored-place port, the live edit buffer, the HLX catalog and a pure tone→preset-blob builder
  (`liveToneBlob.ts`). Exporting the loaded preset and the loaded setlist now runs on the connected Floor; on
  hardware, `exportPreset` wrote a 4.7 KB `.hlx` and `exportSetlist` wrote a 73.8 KB `.hls` holding its 128 presets;
  `importPresets` from that `.hlx` into `setlist 0 / number 4` took ~2 s and the place read back as “Essex A30”,
  then a presets restore put “US Deluxe Nrm” back.
- `toneToPresetBlob` now copies the tone’s global tempo into the rebuilt preset. A hardware `.hls` round trip
  imported 90 of 128 presets (38 were refused by the converter: float-noise values out of range, or a SplitX
  model the plan does not support); 32 places changed, and after the tempo copy the backup restore reported
  “Restored 32 units.” and the next preview showed all 311 presets unchanged. A float tolerance and five-significant
  digit tone rounding let a second import take 92 presets; the remaining 36 all want a different split model
  (`HD2_AppDSPFlowSplitXOver` / `HD2_AppDSPFlowSplitAB` vs the chain’s `HD2_AppDSPFlowSplitY`). After the rounding
  change the remaining restore reported “Restored 4 units.” and the preview was again 0 writes.
- **Split-model `.hlx` tones now convert.** `planHlx`/`planTone` accept an explicit junction-change option, used
  only by the blob builder, so a tone that asks for `HD2_AppDSPFlowSplitAB` or `HD2_AppDSPFlowSplitXOver` changes
  the template’s `HD2_AppDSPFlowSplitY` instead of being skipped. A hardware import of `BAS:WrkngMandrin` (Split
  XOver) into `setlist 0 / number 4` reported “1 presets imported.” and read back that name and fingerprint; a
  presets restore from backup 4 then reported “Restored 1 unit.” and returned the preview to 0 writes.
- **`.hlb` bundle export/import passed on hardware.** `exportBundle` wrote `/tmp/hx-bundle-test.hlb` with the eight
  setlists (128, 128, 4, 8, 0, 0, 0 and 43 presets). A two-preset `.hlb` taken from that bundle imported with
  `scope:"loaded"` and reported “2 presets imported.” with no notes.
- **Default first-empty target probed without writing.** With setlist 3 loaded (presets at 0–7), a deliberately
  unconvertible `.hlx` showed the first empty target was number 8; the import reported “Nothing was imported” and
  wrote nothing. The probe log was removed before the final build.
- **Full-length preset names keep their terminator.** `asciiField` now always leaves a NUL after the name, even
  at 16 characters; `renamePreset` and preset writes already use that helper. `backend-usb-editor.test.ts`
  asserts the 17-byte field for a 16-character name.
- `test/unit/floor-parity-tone-blob.test.ts` checks the tone→blob converter against the synthetic fixtures;
  `floor-parity-files-live.test.js` stays the service-level suite.

## Per-block NAM version selector

- The Workbench inspector's NAM panel now has the standalone's “Amp on this block” heading, its Number, and a
  Version row. `BlockVersionView.ts` groups the original, store and legacy IR version rows for the selected
  capture; the row shows A2 Lite, Lite 16, Lite 14, Pedal and Full, marks the current one, and disables versions
  that are not on the Floor. Choosing an available version sends `levels {do:"useVersion", arg, key}`.
- On hardware a temporary `HD2_AmpNAMLite` block at number 1 showed **A2 Lite** active and the four missing
  versions disabled. No installed Light version was available to switch to; `live-slot-service.test.ts` covers
  the `useVersion` path. The temporary block was discarded by loading another stored preset and returning.

## Live Favorites carried by whole-Floor backup and restore

- `LiveBackupFavourites.ts` reads the live session’s Favorites list into the backup and applies favourite restore
  units through the session’s own `favourites` actions: remove the listed current favourites, import the backup
  records and read the list back to confirm each unit.
- On hardware a session favourite produced “Backup saved: 311 presets, 1 IRs, 1 favourites, 0 damaged kept.”;
  deleting it made the preview list it as `write`, `backup restore parts:["favourites"]` reported “Restored 1
  unit.” and the Favorites view showed it again. With an extra favourite added, the preview listed 2 removals + 1
  write and the restore reported “Restored 3 units.”, leaving only the backup’s favourite. The test favourite was
  removed afterwards. The list is the live session’s Favorites state; it does not read a device-side favourites
  store.

## PC model defaults wired into the live session and the backup

- `LiveDefaultsWiring.ts` opens the PC's `UserDefaultsStore` (`model-defaults.json`) for each hardware session and
  installs it as the session's defaults port, so the `defaults` ask family can save, use, forget and list the
  player's per-model defaults instead of answering “not available in this session”.
- The same store is handed to `ParityBackupService`, so a whole-Floor backup now carries the PC's user defaults;
  a restore preview merges the store's keys into the current state, and a user-default restore unit goes to the
  store (existing keys are kept).
- On the connected Floor, `defaults {what:"list"}` answered “There are no saved model defaults.” (the defaults
  action path is wired). A unit test covers load/save/forget round-tripping through `session.ports.defaults`.

## Live-look stack wired into the live worker

- The live worker now builds `LiveLookService` over `LinkBridgeHost` and the pinned `floor_look.py` worker
  (`src/main/workers/LiveLookWorker.ts`). Its `liveLook` ask accepts `{what:"enable"|"change"|"close", record}`;
  enable is gated on the Floor's own reported `bridgePort`/`liveLook` capabilities and every state change emits the
  existing `liveLook` message. The service and its persistent session are torn down with the hardware session.
- On the connected Helix Floor `liveLook {what:"enable"}` emitted `status:"unavailable"`, `bridge:"no-bridge-port"`
  with the capability reason, and `close` returned to `off`. No live look could be run on this Floor (no bridge
  port); a renderer control to enable live look is still not mounted.

## Whole-Floor backup: live port and dialogs

- The live worker now builds `ParityBackupService` over a live `ParityFloorPort` (`LiveBackupFloorPort.ts`):
  backup reads every setlist (presets as `.hlx` tone content for the `.hxb`), IRs and named settings; the restore
  reads the current Floor state and has per-unit write paths for presets, IRs and settings.
- The backup File-menu actions now choose their paths through the main-process dialogs (`LibraryBackupDialogs.ts`,
  `backupChosen` message) and the worker receives them as `path` / `folder` fields; setlist rename is not included
  by this build yet (favourites and user defaults are wired: see below).
- Restore now opens a preview before writing anything: the `preview` backup request reads the `.hxb` and plans its
  units without touching the Floor, the `restorePreview` message lands in the Workbench server snapshot, and the
  mounted `RestorePreviewHost`/`RestoreDialog` lists the differing units per part. Confirm sends `restore` with the
  chosen parts (Cancel just clears the preview).
- On hardware a whole-Floor backup was created in ~25 s: “Backup saved: 311 presets, 1 IRs, 0 favourites, 0
  damaged kept.” `toneToPresetBlob` now also carries paired cab parameter values, the tone's split/join attach
  positions and models, and its snapshot names, flags, tempo and per-slot enabled states. A failed read-back check
  puts the previous place content back.
- After those fixes a hardware restore of `presets` confirmed the overwritten setlist 1 / preset 003 (“German Xtra
  Red”) with “Restored 1 unit.” The restored blob has a different byte fingerprint from the original (the tone was
  rebuilt through the importer) while the read-back tone is equal, and the journal ends `complete` /
  `confirmed`.

- Restore preset fingerprints are now the SHA-1 of the canonical tone (ignoring `@unnamed`) instead of the raw
  blob hash, so a confirmed restore compares unchanged against its backup on the next preview. On hardware a fresh
  backup previewed 311 presets unchanged / 0 write; after a copy/paste the preview showed 1 write, the restore
  confirmed it, and the next preview showed 0 writes. Backups created before this change (`/tmp/hx-backup-1.hxb`)
  still hold raw-blob fingerprints and compare presets as changed.

## Stored-place parity actions on the live Floor

- The live worker now builds the stored-place service over the connected editor and injects it as the session's
  parity port: `places` read/list, Save As, rename, copy/paste, insert/move and their tickets answer instead of
  "That action is not available in this session yet."
- `LivePresetPlacePort` reads and writes stored presets through the editor's librarian channel, keeps content files
  under the app data folder and uses `FloorPlaceProtocol`'s read-compare-write-read-back. A live read of setlist 1
  returned its 128 places on the connected Floor.
- `test/unit/floor-parity-live-place-port.test.ts` covers read, a tested write (`saveAs`), copy/paste with replaced
  content kept, and rename.

## Downloaded Art pack kept when a look changes

- A Floor look change no longer drops the "Show gear as" choice from `settings.json`. The live session had its own
  empty settings object instead of the record loaded from `settings.json`, so `changeLook` saved only the look keys;
  the next start lost `showGearAs`, `realNames` and `realGearArt` and fell back to the 3D renders even though the
  downloaded real-gear Art pack was installed. The catalog loader now shares the loaded settings record with the
  session (`demo-host-catalog.test.ts`).
- The Art packs page no longer claims a real-gear pack is on the Floor when the Floor reading has no gear overlay
  (`floor-state.test.ts`).

## Standalone parity: validation record and final review

- `docs/QUICKSTART-VALIDATION.md` records the quickstart automated scenarios (mapped to the tests that prove them)
  and the manual real-Floor checklist: it was not run because no Floor hardware was available, and no hardware
  verification is claimed.
- Performance checks in `test/floor-parity-job.test.js`: a long job yields to the event loop between its units;
  progress messages arrive at least every second while a simulated Floor answers slowly; a look change reaches the
  live worker at once (in-process latency measured, not a hardware figure).
- `docs/SECURITY-REVIEW.md` + `test/unit/floor-parity-security-review.test.ts`: TONE3000 allowlist and callback-only
  picking, sandboxed view without preload/Node, narrow IPC/preload surface, update feed and approved-link allowlist.
- The constitution compliance check for the final diff is recorded in `.specify/memory/constitution.md`.

## Standalone parity: snapshot colour, chain multi-select and preset ends UI

- Snapshot colours: the live session now reports each snapshot's colour (`snapshotColours`); the snapshot bar
  model carries it and the active snapshot's colour can be picked from an Automatic / Colour 1–11 select, which
  sends the existing `edit {what:"colourSnapshot"}` ask (one undoable preset step).
- Chain multi-select: `ChainMultiSelect` (chain component + `ChainMultiSelect.ts` service) lists the board's
  blocks as checkboxes; a selection offers Bypass and Remove batch buttons that send the existing
  `several {what, blocks}` asks, and Clear. Mounted in `WorkbenchBoard`.
- Tempo and preset ends: `TempoEndsPanel` in the inspector shows the tempo destination (snapshot / preset /
  global) and the preset's own input impedance, input pad, Powercab and DT inputs, reading and writing through the
  `tempoDestination` and `ends` asks; each change is one undo step in the preset edit buffer and needs Save to keep.
- Tests: `floor-parity-us3-controls.test.ts` (5).

## Standalone parity: picked tones through the tone flow, and the extras guide

- A tone picked in the embedded TONE3000 view now goes through the existing tone flow: `ToneSession.pickTone` runs
  the same lookup, download, NAM library, conversion and link steps as a browser selection without the OAuth
  selection step; `ToneSessionPort.pick` reports it as page messages; the live `tone {do:"pick", toneId}` ask routes
  it from the Application's tone-view wiring to the live tone port. Tests in `backend-tone-session.test.ts`.
- `docs/LIVE-LOOK.md` documents the live look (capability gate, main-process stack, protocol, state/chip, close
  warning and restore, hardware status), the embedded TONE3000 view, real gear names, picture inputs without the
  developer `.live.json`, and Check for Updates. `docs/README.md` links it and the user guide's TONE3000 section now
  covers the in-app view and the Floor extras; the English manual PDF was regenerated.

## Standalone parity: TONE3000 entry, view state and preview stop

- The Workbench's TONE3000 view gains the in-app entry (`ToneViewPanel`): an "Open TONE3000 in this app" button that
  asks the main tone-view service to open the site, reports the slot rectangle as bounds (and on resize), shows
  whether the view is open over the Workbench and offers "Close TONE3000" when it is.
- The existing block preview stops when the embedded view closes: the `toneView` state transition (open → closed,
  whatever closed it — the page, a preset or block change, or a lost link) sends the tray's `end` through
  `toneViewClosed` in `TonePreviewService`; the Workbench message receiver calls it with the tray ask.
- Tests: `floor-parity-tone-view-panel.test.ts` (3) and the preview stop case in `tonePreviewService.test.ts`.

## Standalone parity: the embedded TONE3000 view

- `ToneViewService` owns one embedded child view: its own session partition, no preload, no Node, context isolation
  and sandboxing on. It opens only TONE3000 https pages or the visit's callback URL, guards navigation and
  window-open with the same allowlist, and a tone is picked only when the callback URL (with `tone_id`) loads —
  never from another page. Bounds are reported by the page (`setBounds`, rounded, unusable rectangles ignored), and
  the view closes (detaching and ending the existing block preview through `onClose`) on renderer close, preset or
  block change, or link loss.
- `ToneViewElectron.ts` is the single Electron `WebContentsView` adapter behind that service; `Application` creates
  the service on first ask and sends its `toneView` state messages.
- IPC: the `hx:tone-view` channel with a typed `ToneViewRequest`/`ToneViewReply` contract (open, bounds, state,
  close), a sender-checked `ToneViewIpcController`, and the narrow preload method `toneView(request)`.
- `floor-parity-tone-view.test.ts` now has 8 tests: origin/callback allowlist, restricted webPreferences, bounds
  lifecycle, callback-only picking, and the close/preset/block/link-loss preview-stop events.

## Standalone parity: live look in the Workbench

- The Workbench server snapshot now keeps the `liveLook` message's `LookState` (and the `toneView` state for the
  embedded TONE3000 view). `FloorLookService` exposes `liveLook()`, `liveLookChangeLive()` (whether a look change
  takes the live path instead of the Apply path), `liveLookChip()` and `liveLookCloseWarning()`.
- `liveLookState.ts` adds the chip words for every live-look status (reading, On your Floor · saving, Floor up to
  date, not on your Floor yet, unavailable with its reason), the warning before closing with a look change the
  Floor has not saved yet, and the live-path test.
- `LiveLookChip` (mounted in `WorkbenchView`) shows that chip and the unavailable reason; it renders nothing when
  live look is off. Tests: `floor-parity-live-look-ui.test.ts` (7).

## Standalone parity: the live-look bridge (main process)

- `LinkBridgeHost` reports the bridge capability from the Floor's own `bridgePort`/`liveLook` capabilities and the
  hardware-lease state (`available` / `no-bridge-port` / `busy` / `lost`), owns the one persistent live-look worker
  session and releases it before a lease takes the device.
- `FloorLiveSession` runs the pinned `floor_look.py live` tool as one persistent child (`--json`), forwards its
  `state` / `live` / `saved` / `error` / `gone` lines and writes the editor's look requests to its stdin.
- `liveLookProtocol.ts` builds the look request lines, names each look by the SHA-256 of its canonical JSON, parses
  the worker's events and moves the live-look state (`reading` after a stale answer, `saving` for a look whose save
  is still due, `unavailable` with the worker's words or a lost bridge).
- `LiveLookService` starts the worker on a capable Floor, writes each change to its own input file and sends it at
  once (no Save/Apply), follows the saved answers, emits the `liveLook` LookState message and returns the saved look
  to put back when closing with an unsaved one. Tests: `floor-parity-live-look-service.test.ts` (7) and the bridge
  spike `floor-parity-bridge-spike.test.ts` (4).

## Standalone parity: picture inputs from the Floor and real gear names

- Look picture inputs (`floorLookInputs.ts`): the scene backgrounds, capture slots, model pictures and missing
  pictures a look needs are resolved from the Floor's own look reading (`fromFloor: true`) with no developer
  `.live.json`; an unread look says so instead of guessing. `FloorLookService.pictureInputs()` uses the resolver.
- Real gear names (`realGearNames.ts`): the reference 533-row table maps HX Edit model symbols to the real gear name
  and to the Floor firmware's own name. `gearDisplayName` follows the Real gear names choice; the Focus catalog's
  model names and the Workbench's model facts use it.
- Tests: `floor-parity-look-inputs.test.ts` (4) and `floor-parity-gear-names.test.ts` (3).

## Standalone parity: one capture number and the amp send flow

- Number-level capture-store operations: `CaptureStoreService` lists one number's amp view and missing versions, sends
  one version only when the number lacks it, takes every version off a number, moves one version to a new number
  (upload, then take the old copy off) and migrates a legacy file-n capture after the replace confirmation; firmware
  without the version region is refused before any request is sent.
- `AmpNumberService.decideNumberChange` decides a take-off, a change of number or a send to a different number against
  the whole-library preset scan: stored presets that use the number are named for confirmation, a known preset
  playing the number (loaded or being edited) refuses the change, an incomplete scan refuses it, and without a Floor
  link nothing is queued for later.
- Legacy captures (`place` 0) are listed and planned into their version places: unknown content in the target place
  needs the replace confirmation, another amp's number refuses the move, and an already placed version is left alone.
- Library capture UI: one amp number with its versions, places and state words (`AmpNumberPanel`), the 128-number
  picker/send dialog with its keyboard listbox and version ticks (`AmpNumberPicker`), the replace,
  presets-using-number and refusal dialogs (`AmpNumberDialogs`), wired into the library capture detail when the
  snapshot carries `state.amps`; view models live in `AmpNumberView`.
- `ampIdOfIdentity` moved to `ampNumbers.ts` so main and renderer derive the same amplifier identity.
- Tests: `floor-parity-amp-send.test.js` (5 integration cases), `floor-parity-amp-view.test.ts` (9), additions to the
  amp-number, amp-migration and capture-store service unit tests.

## Standalone parity: live preset files and other-device imports

- Live preset files: `PresetFileService` exports the loaded preset as `.hlx` with its unsaved edit-buffer changes, a
  stored setlist as `.hls` and every setlist as `.hlb`, through the existing `.hlx` exporter and the native container
  adapter, and imports `.hlx` presets (printer files for the first empty places of the loaded setlist, or explicit
  `to` places), `.hls` setlists over the loaded setlist and `.hlb` bundles after the loaded-setlist-or-all question.
  Empty places in a file stay as they are, a file may give its setlists their names, a `seen` guard refuses an export
  when another preset or setlist is loaded, a POD Go `.pgp` is refused with the sentence the player reads, and all
  imports/exports run as one-at-a-time `FloorJobService` jobs with progress and orderly stop.
- HX Stomp, HX Stomp XL and HX Effects presets are translated to the Floor's tone (`otherDevices.ts`): ends and
  topology, controller and footswitch numbers where known, free-switch moves, Variax notes, and a sentence naming
  what was changed and what was left out. A second path, a ninth place, an unknown device or a POD Go file is refused.
- File menu entries: Import Setlist (HLS), Import Bundle (HLB), Import Presets (HLX), Export Setlist (HLS), Export
  Bundle (HLB), Export Preset (HLX). The dialog choices come back to the page as a `fileChosen` request, which the
  workbench sends to the now-`files` parity action; the `fileReport` outcome (text, notes, omitted) is shown by a
  `FileReportNotice` component.
- Favourites files: `.fav` / favourites `.json` export-all, single `.fav`, `.fav`-per-favourite folder export and
  import through the main dialog service, with an imported favourites list appended through the live favourites
  action. The Favorites panel gains Import, Export .json, Export .fav files and a per-row Export .fav button.
- Preset ends: the Variax settings (45..56, 111..116), the chosen Powercab part (254/266/278 + 0..9) and DT part
  (326/335/344 + 0..8) join the global ends (30/134/252/253/380/381), with the Floor's own switches 33/250/324 read
  over the raw editor channel; each change is one undo step.

## Standalone parity: whole-Floor backup and restore foundation (in progress)

- Editing moved beyond the four old block families: placement is catalog-family driven; the live session now has
  block copy/cut/paste/paste-before/after, clear all, multi-block select/bypass/remove, block reset and per-model user
  defaults (save/use/forget), and snapshot copy/paste — each one undoable edit-buffer step. The Workbench controls for
  these new actions are not all wired yet.

- Whole-library dependency guards: every stored preset can be scanned for its capture numbers (the NAM `Model`
  knob, per-snapshot values and controller ranges) and IR slots/hashes (`Index`, snapshot values, ranges and
  `irUuidTable`), with results cached only behind the Floor's fingerprint and re-read when written this session.
  A guard refuses a capture removal or IR-slot clear while a stored preset uses the number, slot or hash, names
  the users, blocks on unreadable presets (a damaged preset is no capture user but a possible IR user) and is
  shown in a scan-progress / affected-presets dialog component. The scan and guard are built and unit- and
  integration-tested against the simulated Floor, but are not yet mounted into a host parity port.

- Capture numbering now follows the one-number layout: every version of one amp (Full included, in the base place)
  shares one number; the version places 1–5 are mapped as data (A2 Lite, Lite 16, Lite 14, Pedal, Full); a number
  that belongs to another amp (`ampId`) is refused as foreign; and re-sending any version reuses the amp's existing
  number. Version-store capability gating reports the version region only when the Floor reports it.

- One-number capture view model and live-look/tone-view foundations: `buildAmpNumbers` groups the store list by
  number with each version's place and state (onFloor, missing, toSend, madeAgain, damaged, foreign, unsupported);
  `AmpNumberService.planAmpSend` sends only the missing versions, names a partial send and refuses unsupported,
  damaged or foreign numbers, and `lateAmpVersions` reports versions that arrived later. The live-look state model
  (off / reading / onFloorSaving / upToDate / unsaved / unavailable with stated reasons) and the embedded TONE3000
  view navigation policy (TONE3000 https pages and its `/callback` path only) exist as tested domain models. The
  snapshot bar now has Copy and Paste buttons for the active snapshot. The live-look bridge/service, the tone view
  itself and the capture-number worker operations are not built yet.

- Command Center, Favorites and Global EQ editing foundations: the live session edits the 24 Command Center
  positions (type/value/label/colour, copy/paste, copy-all/paste-all/clear-all as one undo step, undo/redo/save),
  the Favorites list (save the shown block, copy/paste, rename, move, sort, single and all-or-nothing batch delete,
  place a block with its saved values, 128 cap) and the Global EQ (bypass, mid gain, five bands, undo/redo/save).
  The `.fav` and favourites `.json` codecs exist and extracted `.fav` files follow HX Edit's shape; Global EQ
  settings are classified for backup/restore; Check for Updates is wired from the Help menu through the live worker
  to its dialog. The worker/Main aux operations, views, menus and capability-gated UI are not all mounted yet.

- Added the foundation for the standalone editor's whole-Floor backup/restore parity: shared parity DTOs and
  job/places messages, runtime-validated worker request schemas, a fingerprinted stored-place protocol
  (read → compare → write → read-back), a single-slot job service with a durable restore journal, preset/IR
  caches, backup assembly and content identity, the `.hxb` container and backup-content codec (setlists, presets,
  IRs, settings, favourites, user defaults, damaged meta and identity), the backup extract service, the
  restorable-settings classification, the restore planner/journal, and backup/restore job executors plus their
  UI pieces (File-menu entries, job banner, restore preview dialog).
- The live and demo sessions validate and route the `places`/`backup`/`files` actions through a parity port, and the
  library dialog service accepts the parity file-dialog kinds (using the existing Helix-file dialogs where they
  apply). The host-side backup service encodes/writes/reads back `.hxb` files, extracts without overwriting, and
  runs journaled restore/resume over an injected Floor port; the simulated-Floor integration tests cover backup,
  extract, interrupted-restore resume and damaged-place handling. The renderer gained a stored-place actions
  service, the Save As dialog, a preset-list context menu (copy, paste, insert, move, rename), setlist rename and
  the places ask/notice banner.
- This is not yet a usable feature: no host parity port is wired, auxiliary worker operations are not wired, and
  the menu/dialog are not connected to a host backup action that reads, writes and verifies the `.hxb`. The full
  task list and design are in `specs/001-standalone-feature-parity/`.

## Linux runtime, English-only docs and README updates

- The Linux AppImage/.deb build now bundles the same standalone Python runtime as the macOS and Windows builds, so a
  packaged Linux build does not need a system Python. `scripts/build-linux.sh` and `bundle-backend.py` support Linux
  x64/arm64, and the Linux packaging workflow checks that the bundle manifest records a runtime.
- Removed the French guide (`manual-fr.html` and `HX-Edit-Unbound-Manual-FR.pdf`) and the French runtime note. The
  documentation is English-only for now.
- Added a Linux guide and expanded the README with test status, firmware/capture-store compatibility, IR slot 128
  and Levels safety notes, data locations, credits and legal notices, gear-picture terms and Linux build steps. Made
  Linux a first-class build target in the build instructions and requirements.

## Downloaded Art Packs used by the editor

- The editor catalog now resolves the selected real-gear Art Pack's `named`/`plain` variant folder and only shows
  real-gear photos while "Show gear as" selects that option; a 3D-render choice keeps the 3D/stock fallback. The Floor
  store uses the same resolver, so the editor and the Floor agree.
- Downloaded full-size capture pictures are found in the application data folder on macOS as well as Windows, and only
  a complete picture set is accepted; an incomplete set falls back to the smaller icons.
- Downloading the other real-gear variant no longer replaces a valid recorded variant or a missing "Show gear as"
  choice.

## Drawer inventory at startup and capture deletion

- The first live session state now reads the Floor's User IR slot and capture-store inventories before it is
  published, so the Captures and IR drawers show what the Floor already holds when the app opens.
- Deleting a capture from the Captures drawer now removes the capture-store entry the row shows (with its version),
  or clears the User IR slot for older slot-backed captures, and the drawer is redrawn from the returned state. The
  context menu labels a stored capture by its store number instead of its IR slot.

## Physical Floor drop validation

- The opt-in native desktop-drop regression now drives the real Workbench page and preload against a physical Helix
  Floor: a WAV reaches a confirmed User IR slot, a NAM capture reaches a confirmed store number, and an unresolvable
  drop is visible without changing the Floor.
- Fixed the live transfer path found by that run: page and Main firmware requests no longer collide on operation ids,
  drop outcomes retain the original filename, live INFO accepts its numeric Full-layout tokens and usable blank
  version region, capture stores receive their 8,192-byte float payload rather than a WAV container, and IR names use
  the fixed 32-byte NUL-padded field.
- The drop fixtures now contain a convertible A2 Lite NAM capture and a 1,024-sample WAV accepted by the Floor.

## Linux build workflow and store capture list

- Added a reusable GitHub workflow that builds Linux AppImage and `.deb` installers and uploads them as artifacts; tagged
  releases now include those Linux artifacts too.
- The Captures drawer now reads the Floor's capture-store list when the firmware stores Lite-family captures there. It
  shows each stored capture with its version and a store-number label, instead of leaving the drawer empty while the
  old `state.captures` list only describes User IR slots. Older IR-slot inventory remains available to the Floor-slots
  view for cleanup.

## Renderer assets grouped into css and img

- Moved every renderer CSS file into `src/renderer/static/css/` and every file from `src/renderer/images/` into
  `src/renderer/static/img/`. Updated the HTML links, host asset paths, tests, ignore rules and documentation for the
  new locations; `real_names.csv` stays directly under `src/renderer/static/` and the empty `images/` folder is gone.

## Renderer static assets grouped

- Moved all renderer CSS and CSV assets into `src/renderer/static/` and updated the HTML links, `workbench.css`
  imports, tests and documentation. The built CSS continues to live under `build/renderer/static/`.

## Workbench is the startup layout

- The app now opens in the **Workbench** layout instead of **Rig on stage**. Classic+ and Rig on stage remain available
  from the layout chooser.

## NAM converter consolidated with the sidecar

- Moved the nine vendored helix-lt-nam converter files from `lib/nam/` to
  `sidecar/nam/vendor/helix-lt-nam/`, keeping their LICENSE and the training-tools clone beside the converter.
- The sidecar now finds its default converter relative to `server.py` in both the checkout and the packaged bundle.
  The bundler copies one `sidecar/nam/` tree instead of staging `lib/nam` separately; `lib/` now holds only the
  pinned Floor tools.
- Updated path helpers, tests and documentation for the single NAM root. The conversion and optimization behaviour is
  unchanged.

## Retired Python reference tree removed

- Removed the retired Python reference tree: 43 retired Python session/HTTP source modules and two developer-only test
  files. The app, build, packaging and standard test gates never used it.
- Removed the parity-fixture generator that imported that tree. The generated fixtures remain checked in as frozen
  parity evidence; the sidecar, converter, pinned Floor tools and TypeScript runtime are unchanged.
- Updated the documentation, source comments, test paths and bundle layout tests for the post-removal layout.

## Single runtime: Phase 6 completion

- One Electron runtime on both platforms: TypeScript demo and live session hosts, with a slim Python NAM/audio
  sidecar (`sidecar/nam/`) and the pinned HX Unbound Floor tools. There is no Python session/HTTP backend, no
  forced-Python host and no backend URL in the app, build or standard tests. The old Python backend has been removed.
  The only Python processes the product runs are the NAM sidecar and the Floor tool.
- **A/B Hear** is live in the default session. It picks the last guitar recorded in Levels or NAM's input file, renders
  or reuses a loudness-matched original/optimized pair, plays the original and then the optimized version on PC
  output, refuses an output identified as the Floor, and cancels render and playback on Stop or session close. The
  offline demo withholds it with an explanation; it is not delegated to a hidden legacy path.
- **Levels** is live: recorded-guitar or NAM-input scan over USB audio, per-snapshot output-Level trims, Apply, Undo,
  guitar recording/removal and cancel. Loudness measurement and audio I/O use the slim NAM/audio sidecar; routing,
  USB editing, undo records and saved guitar persistence are TypeScript. The offline demo withholds Levels.
- **Floor look and Art packs** are live in TypeScript. Look choices persist locally; Art-pack downloads/cancel/dismiss,
  readiness, and Save/Send/Apply/Check run the pinned Floor tool. The live worker releases its USB session under a
  hardware lease for the tool and recreates it while the Electron app stays open. The separate send window, app
  quit/relaunch handover and `floor-send.json` handover are gone. The firmware builder's `.live.json` developer file is
  still required for a transfer and missing prerequisites are reported.
- The standard Python suite is the self-contained sidecar suite under `sidecar/nam/tests`; the retired Python oracle
  tests have been removed. `scripts/bundle-backend.py` stages the worker modules, converter, training requirements,
  pinned Floor tool and Python runtime, with no Python session source tree.
- The `.hlx` converter is TypeScript. `.hls`/`.hlb` containers remain demo-only, the TONE3000 page remains the site's
  own browser page, and hardware-dependent checks remain explicit limitations.

## Repository formatting

- JS/TS/TSX, JSON, YAML, Markdown, CSS and HTML now use Prettier (`npm run format`, `npm run format:check`). The
  settings live in `package.json`: 120 columns and double quotes for TypeScript; `.prettierignore` excludes generated,
  tool-managed, retired and data-only files. Python and the vendored tools stay outside Prettier. ESLint's file-length
  warning is raised to 600 lines to account for the 120-column wrapping of the existing modules.

## TypeScript application, renderer and backend groundwork

- The Electron source is now strict TypeScript with `allowJs: false`: main-process services and IPC controllers, preload, shared IPC/protocol contracts, the renderer, Focus Mode, and the pure Workbench domain under `src/domain/workbench/`. Main and preload compile to `build/main/` and `build/preload/`; Vite still builds the renderer.
- The main process is split into `Application`, `WindowManager`, `MenuBuilder`, sender-checked IPC controllers and services for the app protocol, config, dialogs, paths, TONE3000 keys and desktop logging. The preload exposes a typed `window.hxApi` (`window.hxWebview` remains an alias) with typed channel names, commands, messages and DTOs shared by both sides.
- The Workbench engine is replaced by `workbench/WorkbenchFacade.ts` over the extracted chain, history, inspector, library, levels, preset, layout, tone and floor services. The pure layout/chain rules moved to `src/domain/workbench/`. All Workbench and Focus components, hooks, views and dialogs are TSX; `LibraryView` is split into a shell plus capture, slot, version, dialog and floor-action modules. The Art packs modules are TypeScript and the Python library page strips their annotations when it inlines them.
- Guard tests now follow the TS/TSX paths and the Vitest suites cover the shared bridge/formatting, service logic, IR WAV conversion, msgpack catalog decoding, floor-pack view models, Workbench services and shared contracts. Electron smoke checks confirm both pages and the layout/library views boot without console errors.
- Phase 6 is implemented in TypeScript on the default paths. `src/domain/backend/` defines the `ISessionService`/`INamProcessor` contracts and carries ports of HX Edit's msgpack catalog decoding, model/parameter/catalog assembly, NAM model metadata, DSP-cost measurement, Helix blob/HLX/model/assignment conversion, IR WAV conversion, NAM library/TONE3000 logic, TONE3000 session orchestration, the demo session, the live session, and the Helix USB wire protocol/editor layer, with Python parity tests and committed fixtures. Atomic-file writes are under `src/main/services/`, and the newline-delimited JSON-RPC NAM sidecar plus `NamSidecarClient` handle conversion; the sidecar is staged in the packaged `Resources/backend` bundle.
- The TypeScript demo host is selected automatically when no editable Helix is detected on USB, and an editable Helix starts the TypeScript live session in the USB worker (`HX_UNBOUND_TS_DEMO=1` forces the demo). Session boot, page asks and live status use typed IPC (`hx:boot`, `hx:command`, `hx:live-status`); file routes and assets remain on the `hxapp://app` protocol. The demo host builds the catalog and assets from HX Edit and the renderer, serves the local `/api/*` and `/assets/*` routes, mirrors TONE3000 downloads into its in-memory library, and uses the sidecar for NAM conversion. The live host adds the USB session, persistent library view/metadata/import/export/pictures, native `.hlx` import/export, controller/footswitch assignments, TONE3000 selection through a worker-to-main browser-open bridge, User IR slot inventory/install/preview/clear with read-back verification, optimizer/version training over the NAM sidecar with the training-tools download, Levels, A/B Hear and Floor look/Art packs.

## React-owned renderer state and shared controls

- Removed the three classic page scripts (`pane_controls.js`, `live-banner.js`, `demo-helpers.js`) and the
  `CLASSIC_SCRIPTS` Vite copy plugin. Their behaviour now lives in ES modules under `src/renderer/shared/`:
  explicit-catalog formatting, `useParamDrag`/`ParamControl`, `useHostBridge`, `useLiveStatus`, `LiveBanner` and
  `DemoTonePanel`. The HTML pages load `/api/boot.js` and the module entry only.
- `app.jsx` connects the host bridge before mounting and no longer uses `flushSync` or controller initialisers.
  Focus View now has a `useReducer` `FocusContext` and context-driven header, stage, deck, Floor preview, picker,
  Look and chain-strip components; `focus-controller.js` is gone.
- Workbench has a reducer-backed `WorkbenchContext`, a React page shell and the target feature component/hook
  folders. The engine in `workbench/engine.js` is started by the provider, and all full views, drawers, the chain
  board, inspector, picker, half views, mini-chain, tool card, TONE3000 tray and dialogs are React components fed by
  context models. The transitional `workbench/runtime.js`, `useWorkbenchRuntime`, the actions-current bridge and every
  dedicated React root are gone. The Workbench's pure layout modules and all six `floor_packs/` view-model modules
  remain framework-free, and `library_card.html` keeps using the inline concatenation path. React `ArtPacksView` and
  `FloorChip` render the same models in both pages.
- The top-left layout menu button's brand icon shows again: its SVG reused the `.app` class of the page grid, which
  collapsed the mark to a 2 px strip; the mark now has its own `.mark` class.
- The Workbench server snapshot now has one owner: the provider-scoped object is updated before the engine handles a
  host message and is read by the engine and its React views alike; the engine no longer keeps catalog/state/DSP/
  library/look/Floor/tone/pin copies. The `.app` layout, full and half classes are derived from context view state.
  The tuner overlay and library drawer drag ghost are React-controlled, and the remaining dead DOM builders were
  removed. The engine now only reads element geometry for drag targets, chain sizing and native tool placement.
- The preload contracts (`#save`, `#tuner`, `window.hxWebview`, `window.__HX_BOOT__`) are unchanged, and the Node
  and Python guard suites were updated in lockstep with the removed sources.
- Chain dragging again reaches the nearest place within 44 px of the pointer, and the offered lane-B places sit just
  under lane A instead of overlapping the next path, so a block can be dragged to the other path reliably.
- Dropping files on the Workbench's Captures or IRs drawer now imports them onto the Floor's User IR slots. A dropped
  `.nam` capture joins the NAM library and is uploaded through its A2 Lite conversion; a dropped `.wav` impulse
  response is uploaded directly. Both use the lowest free slot 1–127, leave the chain untouched and report refused
  files. The Electron preload resolves the dropped files' paths; the main process reads the files, so the renderer
  never touches the file system. The offline demo adds them to its in-memory slots with the same drawer feedback.
- Right-clicking a capture or IR row in a drawer opens a menu with a red Delete button. Delete clears that User IR
  slot: a NAM capture stays in the local NAM library, an IR is removed from the Floor, and a slot used by the loaded
  preset is still refused.
- Workbench CSS was split into feature sheets; `workbench.css` remains an ordered `@import` sheet so the cascade stays
  stable while those sheets now live under `src/renderer/static/`.

## TypeScript HLX converter

- Replaced the optional Rust `hxconv` helper and the later Python reference with TypeScript modules under
  `src/domain/backend/helix/`. `.hlx` export and edit-plan import keep the same live-session behaviour and app API.
- Removed `tools/hxconv` and `scripts/build-hxconv.py`, and removed hxconv staging from `bundle-backend.py`. Building
  needs no Rust/cargo toolchain; the converter reads HX Edit's `.models`, `HX_ModelCatalog.json` and `Helix.sym`
  directly.

## Retired Python reference

- The retired Python session/HTTP backend was kept as an unshipped developer reference only. Its source modules and
  opt-in Floor capture contract test were later removed; neither the runtime, the build nor the standard test gate had
  read the tree.
- The generated bundle remains `build/backend/` and is packaged as `Resources/backend/`, but it now contains only the
  slim NAM sidecar, its requirements, the converter, the pinned Floor tool and the Python runtime.

## Root-level converter and Floor-tool library

- Moved `backend/lib/` to root `lib/`: the bundled NAM converter files are `lib/nam/` and the HX Unbound Floor tools
  submodule is `lib/hx-unbound-floor/`. The submodule path and `.gitmodules` section use the new location, and the
  gitignored training clone is now `lib/nam/helix-lt-nam-fit/`.
- Updated runtime lookups in `library_backend.converter_path()`, `demo_session`, `floor_send.tools_root()`,
  `floor_store`'s CLI default, and the NAM converter error text. The bundler still stages the same paths inside the
  backend bundle (`build/backend/lib/nam` and `build/backend/lib/hx-unbound-floor`), so the packaged layout does not
  change.
- Updated the bundler/setup path roots, layout tests and documentation links. The converter and Floor tools now
  resolve from the repository root when running from a checkout.

## Root-level Electron project

- The `frontend/` wrapper is gone. Its directories now live at the repository root beside `backend/`, `docs/` and
  `scripts/`: `src/` (main, preload, renderer and shared), `resources/` (app icons), `test/` (Node tests), and the
  generated `build/` and `node_modules/`. `vite.config.mjs` moved to the root too.
- The former `frontend/package.json` was merged into the root `package.json` (product metadata, Electron `main`,
  React/Vite/Electron dependencies and their scripts); the former `frontend/package-lock.json` became the root
  lockfile. `npm install`, `npm start`, `npm run build`, `npm test` and the build scripts now run from the repository
  root. Root `npm install` installs the npm dependencies, and its postinstall sets up only the sidecar requirements
  so it does not recurse through the root install.
- Vite writes `build/renderer`, the backend bundle is `build/backend`, and electron-builder reads `src/`, `resources/`
  and the root manifest directly. The moved frontend guide is [FRONTEND.md](FRONTEND.md). CI workflows, path tests,
  backend UI-asset discovery and the build/setup scripts follow the root layout.

## Main-process IPC and service folders

- The Electron main process is now organised under `src/main/`: `main.js` and `menu.js` stay at its root,
  Electron IPC registration and window-message helpers moved to `ipc/index.js`, and the main-process infrastructure
  modules moved to `services/` (`app-protocol.js`, `backend.js`, `desktop-log.js`, `library.js`, `live.js`,
  `paths.js`). Long-running client work now lives in the Node `worker_threads` workers and the slim NAM sidecar.
- `main.js` now supplies dynamic window/library getters to `registerIpc(...)`; the sender guards, Workbench choose /
  export handlers, key-window handlers and window messages are kept together in the IPC module. There is no backend
  supervisor or long-lived HTTP child process.
- Added Node tests for the IPC sender guards, dynamic library lookup, key-window handling and window messages, and
  extended the layout guard for `ipc/`, `services/` and `workers/`. The frontend suite is now 66 tests.

## Bundled model pictures

- Workbench and Focus View now always draw stock model pictures from the app's own generated render set in
  `src/renderer/static/img/helix_model_icons/hxedit`, instead of HX Edit's `res/icons_models` (or a prepared
  copy's `icons_models_3d`). The bundled set uses HX Edit's stock picture names, so `icons.json`, optional full-size
  renders and the Floor-art path keep matching it. `focus_view.art_folders(settings)` no longer takes an HX Edit
  resource path; capture icons, model-chain pictures and Floor backgrounds stay app assets.
- Floor Send already supplied the app's own model pictures through `floor_send.models_folder()` and the tools'
  `HX_ART_DIR`. The bundled Floor tools still need HX Edit's catalog/ID metadata and its icon directory listings to
  build their picture mapping.
- Added [DEPENDENCY.md](DEPENDENCY.md), linked from the docs index and the setup guides: it lists the remaining HX
  Edit data needed at startup, for live USB, for `.hlx` import/export and for the Floor tools, and what must replace
  each item before HX Edit can be uninstalled.

## Electron process layout

- The Electron frontend's source is now split by process in the conventional layout: `src/main/` for the
  main process (its root `main.js` and `menu.js`, with `ipc/` and `services/` as described above), `src/preload/`
  for both preloads and their page-host bridge, `src/renderer/` for both React pages, their assets and the
  TONE3000 key window page, and `src/shared/` for code both sides import. `package.json` now
  points its Electron `main` at `src/main/main.js`.
- IPC channel names (`hx:messages`, `hx:choose`, the key window's `hx:key-*` calls, …) are declared once in
  `src/shared/ipc.js` and used by both the main process and the preload scripts instead of being repeated as string
  literals on each side.
- The app icons moved from `build/` to `resources/`; electron-builder now uses `resources` as its
  build-resources folder (macOS generates `resources/icon.icns` from `resources/icon.png`). The generated icon is
  still gitignored.
- The layout is covered by tests: source is restricted to those four folders, the Electron entry and preload paths are
  checked, and the shared IPC contract must remain unique and wired on both sides. The frontend suite is now 65 tests.

## Desktop log survives a closed terminal

- The desktop logger mirrored each line to the terminal with `console.log` before writing `logs/desktop.log`. If the
  terminal or script that launched Electron had gone away, its stdout pipe was closed; the next log line threw an
  unhandled `EPIPE` and Electron showed an Uncaught Exception dialog. Because the terminal write came first, that
  line was also missing from the file. This could surface around a Floor tool handover or relaunch.
- `src/main/services/desktop-log.js` now writes the file record first and mirrors it to stdout only as a best-effort extra. A
  terminal stream error stops mirroring without throwing, and later log lines still reach the file.
- Node tests cover a healthy terminal stream, a pipe that fails with EPIPE, a synchronous stream error, and a child
  process whose stdout pipe is closed by its parent. The frontend suite is now 62 tests.

## React 19 renderer

- The two Electron renderer pages now use React 19.3.1 (`createRoot` + `flushSync`) and Vite 8. The Workbench is split
  into `WorkbenchPage` plus header, side, chain board, inspector, tool, view and firmware-note components; Focus View
  is split into `FocusPage` plus header, stage, look, picker, Floor-preview and deck components. The source is in
  `src/renderer/workbench/` and `src/renderer/focus/`.
- The existing page logic was moved out of the HTML into ES-module controllers (`workbench-controller.js`,
  `focus-controller.js`). The React entry renders the component shell and then initialises the controller, which
  still owns the detailed canvas/controls logic. Shared classic helpers stay preloaded by the page.
- Vite builds `build/renderer/` (HTML, hashed React bundles under `static/`, classic helpers and CSS); it is
  a generated, gitignored tree. `npm start` builds first, the desktop build scripts run the build before packaging,
  and Electron serves `Resources/renderer` in the packaged app. The tools read pictures from the source `src/renderer`
  asset root via `HX_EDIT_UNBOUND_RENDERER` (not a runtime path).
- Component styles are separate stylesheets. The Art packs CSS string that was injected by the Art packs script moved to
  `floor_packs.css`, linked by both pages; the React components and controllers contain no embedded style blocks.

## Floor Check and transfers without a restart

- The pinned Floor tool runs inside the live session. For Check, Save for the Floor, Send and Apply, the live worker
  releases its USB editor session under a hardware lease, the tool runs, and the worker recreates the session and
  reloads the edit buffer. The Electron app, its window and its undo history stay in place; there is no separate send
  window, no `app.quit()` and no relaunch handover. Cooperative cancellation and close cleanup stop the tool and
  restore the session.

## Focus View block picture

- Focus View's large block canvas was blank after the move to Electron's `hxapp://` renderer, while the chain-strip
  thumbnail still showed. The picture loader set `crossOrigin = 'anonymous'`, asking Electron's custom protocol for a
  CORS response it does not provide; the image errored, the canvas stayed 1 x 1 and the gear was hidden. The pictures
  are served same-origin under `/assets/`, so they now load directly and their pixels remain readable for the
  transparent outline cut. The Floor preview's block picture uses the same canvas and is fixed too.

## NAM converter folder and bundled HX Unbound Floor tools

- The nine bundled NAM converter files (`nam2ir.py`, `hx_ctl.py`, `hx_dfu_reboot.py`, `nam_lite.py`, `nam_pack.py`,
  `sasm.py`, `ssim.py`, `recips_table.json`, `LICENSE`) moved from `lib/` to `lib/nam/`. Every backend
  path and the bundler follow them; the optional `helix-lt-nam-fit` runtime clone stays beside the converter at
  `lib/nam/helix-lt-nam-fit/` (gitignored), and the bundle stages `lib/nam/` beside `src/`.
- HX Unbound Floor is now the pinned git submodule `lib/hx-unbound-floor` (commit `fb5fd6c`, the Floor tool
  contract 9). `npm install` / `npm run setup` initialise the submodule, the test and build workflows checkout it
  recursively, and `bundle-backend.py` copies `helix-floor/` plus the licence files to `lib/hx-unbound-floor/`.
  `floor_send.tools_root` finds the bundled checkout without `HX_UNBOUND_FLOOR` or the `floorTools` setting; those
  overrides still select another checkout.
- Art packs' newer Floor tools need the bundled `libusb-package` on macOS as well as Windows. It is now in
  `requirements-dev.txt` and both bundled runtimes, so `floor_send.readiness` on this Mac now reports only the
  firmware builder's `.live.json` as missing. The Floor tool's own `helix-floor/floor/auto/live.json` is also
  recognised for the developer file.
- `hx_resources.find_resources` is the shared HX Edit 3.82 resource lookup. It accepts `HX_EDIT_RES` and
  `HX_EDIT_SOURCE_DIRECTORY`, and finds the macOS app bundle's `Contents/Resources` as well as the Windows install.
  This fixes the Floor-tool readiness check that previously called HX Edit missing on macOS.
- The Floor tool's capture-set send/look/status contract now runs against its own stand-in Floor (6 tests pass with
  `HX_EDIT_RES`); a read-only `floor_look.py status` through `floor_send.read_floor` was also checked against the
  connected physical Floor (manifest/store and firmware read, no write). A real Send/Apply still needs the firmware
  developer file, which is not in this repository; the page reports that one missing piece.

## Live library, slots, assignments, Levels, optimization and TONE3000

These features landed first in the Python reference and were later ported to the TypeScript runtime; the current
implementation lives under `src/domain/backend/live/`, `src/main/services/` and `sidecar/nam/`.

- The live session now owns the persistent NAM library from `nam_library.Library` (`library_backend.py`) instead of
  an empty placeholder. NAM/IR actions, library edits, import/export and picture uploads are wired for the live
  session; the library files live under `<HX Edit NAM>/NAM Library`.
- Added the Line 6 User IR protocol to `floor_usb.py` (list, descriptor, sample read, upload, clear, rename) with
  `ir_wav.py` for host WAV conversion. `live_slots.py` verifies slots by content id, installs, previews in slot 128,
  clears, tracks Pedal/Light 16/Light 14 version slots, and merges the resulting captures into the page's state.
- `helix_assign.py` + `live_assign.py` read and write controller/footswitch assignments: parameter controller,
  travel, MIDI CC, bypass footswitch, footswitch label/colour/momentary mode and bypass MIDI CC.
- `live_levels.py` implements Levels over the live session: recorder, scan of the loaded setlist's presets and
  snapshots through USB audio, per-snapshot output-Level trims, Apply, Undo and routing restore. A scan never saves;
  a multi-preset Apply saves the changed presets.
- `library_backend.py` runs the optimizer/light-version jobs and the optional training-tools download
  (`nam_optimize`, `nam_light`, `nam_tools`), with A/B `Hear` renders (`nam_ab`). Training tools install to
  `<HX Edit NAM>/train-venv`; the jobs report progress and can be cancelled.
- Added the TONE3000 select-tone flow (`tone_session.py`): the saved Publishable Key is the OAuth client_id, the
  site's choose-tone page opens in the default browser, and the first compatible A2 model is downloaded into the
  library. The Workbench's TONE3000 view is now this flow, not the retired embedded browser.
- Background work queues messages through `SessionBase.push()`, and the Workbench polls `{name: "poll"}` every 500 ms.
  This is how Levels, optimizer, TONE3000 and library conversion progress reach the page.
- On macOS the app, sidecar and Floor tools share the documented Application Support folder for the NAM library,
  training tools, Level data and the TONE3000 key.
- Packaging adds the audio packages (`numpy`, `sounddevice`, `soundfile`) to the bundled runtime. The demo still
  keeps its in-memory sample library and does not run the live slot scan, Levels, A/B Hear or training jobs.

## Live preset naming, JSON export and Floor look / Art packs

- The live session can rename the **stored preset** after a confirmed Save. The page's pending-name flow now sees
  `presetRenameReady`, and `rename {what: 'preset', …}` uses HX Edit's Librarian operation 3 with a fallback to
  editor command 6 on units that refuse the first form. The setlist's names are read back before the outcome is
  reported; the edit buffer and undo history are untouched.
- The live session exports the Workbench's preset JSON (same shape as the demo's export) plus a `blob` field with
  the edit-buffer document; the top-bar Save shortcut and File → Export Preset JSON now work in a live session.
  Importing that live-exported JSON puts the blob back into the edit buffer. A demo-format JSON (without the blob)
  is also imported through the Workbench validator and rebuilt as snapshot parameters; it supports the model kinds
  the live session can place. A single `.hlx` preset exports and imports live through the TypeScript converter (its
  chain only on import); `.hls`/`.hlb` containers remain offline-demo commands.
- The live session reads the unit's setlist names and can show another setlist's preset names (`state.setlists`,
  `state.looking`) without loading anything; a preset chosen in that list loads through the normal setlist/number
  path. The FakeEditor and USB fake cover this flow.
- The live session now owns the Floor look and Art-pack state in `LiveFloorService`: look settings persist in
  `settings.json`, Art-pack downloads/cancel/dismiss and Show gear as are handled, and Save/Send/Apply/Check run the
  pinned `hx-unbound-floor` tool under the worker's hardware lease while the app stays open. Missing tools or the
  firmware `.live.json` are reported by the page state; there is no separate send window or relaunch handover.
- `helix_native` also reads HX Edit's plain `.hlx` JSON (in addition to the encoded container wrapper).
- Added `tools/hxconv`, a small Rust helper using hx-catalog. `scripts/build-hxconv.py` builds it; bundle-backend
  builds and copies it into the bundle's `bin/`. The live session's File → Export Helix File writes a real `.hlx`
  HX Edit `L6Preset` document with the Helix Floor `device`/`device_version` fields the envelope uses. The export
  dialog follows the backend's filename extension: `.hlx` for the live session, `.hls` for the demo's conservative
  export. `.hls`/`.hlb` container import/export stays in the offline demo.
- On a connected Helix Floor, hx-catalog's rebuilt `.hlx` blob was written and read back empty; hx-catalog's own code
  states that the pedal refuses such rebuilt documents (the per-number wire widths and engine tags are not carried
  by `.hlx`). The live import uses an edit plan and the unit's model, typed-parameter and bypass commands instead: it
  clears the old blocks, verifies the read-back and restores the previous edit buffer on any refused step. Paired-cab
  settings and unnamed trailing parameter values stay at the unit's defaults and are reported. Snapshot values,
  endpoints and controller assignments remain the live preset's own.
- Hardware also showed the Helix Floor refuses Librarian rename opcode 3 and accepts editor command 6 only with a
  fixed 16-byte, NUL-padded name; unpadded names left stale bytes after the new label. `rename_preset` now sends that
  field and falls back to the Librarian form only when the editor form is refused.

## Documentation refresh

- Rewrote the user documentation around the current Electron app: platform guides, the Floor setup and live
  workflow, product status and the English manual.
- The separate macOS manuals were folded into the platform-neutral manuals. The manuals no longer describe the
  retired `setup-macos.sh`, `setup.ps1`, `start.ps1` or HX Edit-injection workflow.
- Documented the wired live library/slot/assignment/Levels/optimization/TONE3000 tools and the remaining boundary:
  the offline demo keeps its in-memory sample library; live preset JSON export, stored-preset rename and Floor
  look/Art packs are now documented as wired. Live preset-JSON export and import (live and demo formats) and
  setlist browsing/loading work; a single `.hlx` preset works live through the TypeScript converter, while
  `.hls`/`.hlb` containers remain offline-demo commands.
- Documented current data locations (the app's `desktop.json` and log, and the TONE3000 key). Demo library and demo
  edits are session-only.
- Documented the Electron preload's override of the top-bar Save button: it, and the Ctrl/⌘+S shortcut, run preset-JSON
  export. The confirmed live flash save is reached from the **Save** control in the **Presets** view.
- Screenshots from earlier UI builds are retained as an archive and are no longer used in the manual.

## Electron-only application

- Electron is the only page host on macOS and Windows. The renderer is static content in
  `src/renderer/` served by Electron's `hxapp://app/` protocol. The TypeScript session host answers the local API and
  asset routes in-process; `/api/boot.js` is generated by Electron from the session host's boot configuration.
- Removed the native platform layer and all HX Edit-injection/launcher code (the Windows C#/WinForms/WebView2
  helpers, the macOS Objective-C/Frida helpers, the native panes, the TONE3000 browser driver and the old script
  launchers). HX Edit 3.82 is now only a source of local catalog files and (for USB) the platform library/driver.
- The preload exposes `window.hxWebview` through `contextBridge`; `window.chrome.webview` and the plain-browser host
  are gone. The Workbench and Focus view share the same page protocol and the same session.
- The interface has three built-in layouts — Workbench, Classic+, and Rig on stage — plus the Focus view, the DSP
  display, the tuner and the top-bar snapshot/tempo controls.

## Live Workbench over USB

- The TypeScript live session in the USB worker implements the Line 6 MessagePort/editor protocol (`0x14` load preset,
  `0x15` set edit buffer, `0x16` get edit buffer, `0x17` current preset, `0x47` save preset, `0x4f` HX Unbound
  identify query and the librarian preset list) over Node `usb`; macOS uses HX Edit's `libusb-1.0.0.dylib`, Windows
  uses the bundled `libusb-package` DLL.
- The TypeScript editor reads and writes the unit's `l6-helix` edit-buffer blob without rounding round-tripped
  sections. The session turns it into the Workbench's state and writes edits back: parameters, bypass, Mono/Stereo,
  models, add/remove/move, tempo, snapshots (recall, per-snapshot values/bypass and name), routing, preset load and
  undo/redo.
- A confirmed **Save** writes the edit buffer to the preset's stored slot. It is a flash write and requires the
  page's explicit confirmation. Without a unit, or with HX Edit holding the interface, the app falls back to the
  in-memory demo and the banner explains why.
- A five-second live-status check follows unit-side changes (a preset switch or a knob move) and reloads the page's
  state. **File → Reload From Helix Floor** re-reads the unit and clears the session undo history.
- Capture/IR/library actions, assignments and the NAM/IR slot tools are wired into the live session (see the section
  above); the demo still simulates them in memory.

## NAM library and files (offline demo)

- The offline demo opens an in-memory preset and a temporary capture library, including a few seeded captures and IR
  slots. It accepts `.nam` files/folders, a picture per capture, Helix `.hlx`/`.hls`/`.hlb` containers and the app's
  preset JSON; it can export the loaded preset JSON, a conservative HLS and `.nam` captures.
- The live session now uses the persistent library, conversion/inventory code and slot verification; the demo still
  uses an in-memory sample library but TONE3000 downloads are mirrored into it. Demo imports are not written to the
  shared `HX Edit NAM` library.
- The demo converts an imported `.nam` to an A2 Lite `.wav` when the bundled converter can handle it, and reports
  why when it cannot. It never writes to the Floor.

## Packaging, builds and releases

- Root npm commands are the single entry point: `npm install` (both halves), `npm start`, `npm test`,
  `npm run dist:mac`, `npm run dist:win` and `npm run bundle:backend`.
- Both desktop builds bundle a Python 3.13 runtime (`python-build-standalone` via `uv`), the slim NAM sidecar modules,
  the converter files from `sidecar/nam/vendor/helix-lt-nam/`, the HX Unbound Floor tools from their submodule, the
  audio packages needed by Levels/A-B and `libusb-package` on both platforms. No Python session/HTTP tree is copied.
- The macOS build writes `dist/HX-Edit-Unbound-<version>-mac-<arch>.dmg`; the Windows build writes
  `dist/HX-Edit-Unbound-<version>-win-x64.exe` (NSIS). Both are produced by reusable GitHub workflows.
  Pushing a `v*` tag builds both and publishes the `.dmg` and `.exe` on the GitHub Release.
- Tests run on macOS and Windows for pushes to `main` and pull requests. The Python suite is configured in
  `pyproject.toml` under `sidecar/nam/tests`; the frontend uses `node --test`.
- The packaged renderer is unpacked from the app asar as the asset root for pictures and metadata; the Electron main
  process passes that path in `HX_EDIT_UNBOUND_RENDERER` (not a runtime path). The backend bundle carries no renderer
  copy.

## Earlier history

- The project began as a launcher that ran a patched local copy of HX Edit with NAM, TONE3000 and Floor tooling
  injected. Those launchers, the Frida/WebView2 integration, and the portable ZIP/script installers have been
  removed.
- The live USB editor, the NAM A2 Lite converter, the Helix Floor/LT USB protocol work, the shared NAM/IR slot
  rules and the Level presets experiments came from that earlier work. Some of their backend modules remain as
  reference and test material; only the functionality described in the current manual is wired into the Electron UI.
- Credits and upstream lineage are in [README_UPSTREAM.md](README_UPSTREAM.md).
