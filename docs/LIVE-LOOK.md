# Live look, the embedded TONE3000 view and the other Floor extras

This note describes the HX Unbound extras that stand apart from the HX Edit parity set: a look change
shown on the Floor at once, TONE3000 inside the app, pictures sent without the developer `.live.json`, real gear
names, and Check for Updates. The reference designs are the standalone's `LIVE_LOOK.md`, `LINK_SHARING.md` and
`GEAR-PICTURES.md`.

## Live look

A look change (category scene, background, preset background or capture picture) goes to the Floor's screen at once:
no Save, no Send, no Apply. The look is then saved to the Floor's card in the background, and the status chip shows
**On your Floor · saving** until the save is done, then **Floor up to date**.

- **Capability gate.** `liveLookUnavailableReason` needs the firmware's `bridgePort` and `liveLook` flags. A Floor
  without them (or without the pinned `floor_look.py`) is told why live look is unavailable; the existing Apply path
  keeps working and nothing is faked.
- **Main process.** `src/main/services/floor/LinkBridgeHost.ts` reports the bridge capability (`available`,
  `no-bridge-port`, `busy`, `lost`) and owns the one persistent worker session; a hardware lease releases it before it
  takes the device. `FloorLiveSession.ts` runs the pinned `floor_look.py live --json` as that persistent child and
  forwards its events. `LiveLookService.ts` turns a look change into its own input file and a `look` request, follows
  the worker's answers and emits the `liveLook` message. `liveLookProtocol.ts` (domain) holds the line protocol and
  the state transitions.
- **State.** `src/domain/backend/floorlook/liveLookState.ts`: `off`, `reading`, `onFloorSaving`, `upToDate`, `unsaved`
  and `unavailable(reason)`. `liveLookChip` and `liveLookCloseWarning` give the chip words and the close warning;
  `liveLookTakesChanges` says whether a look change goes the live path.
- **Workbench.** The server snapshot carries `server.liveLook`; `FloorLookService` exposes the chip, the close warning
  and the live-path test; `LiveLookChip` (in `WorkbenchView`) shows the chip and the unavailable reason.
- **Closing.** Closing with a look change the Floor has not saved warns (`liveLookCloseWarning`); when the live look was
  on, `LiveLookService.close()` returns the saved look to put back on the Floor's screen.

**Hardware status.** The live worker now builds `LiveLookService` over `LinkBridgeHost`/`FloorLiveSession` and
routes the `liveLook` ask (`{what:"enable"|"change"|"close", record}`). On the connected Helix Floor, enable emitted
`status:"unavailable"`, `bridge:"no-bridge-port"` with the capability reason, and close returned to `off` — this unit
reports no bridge port, so no live look change was run. The service itself is tested against a simulated bridge
session (`floor-parity-live-look-service`, `floor-parity-bridge-spike` and `floor-parity-live-look-worker`). A
renderer control to enable live look is not mounted yet; measure latency and the first save on a bridge-capable unit
before relying on the timings the standalone notes quote.

## TONE3000 inside the app

`ToneViewService` (`src/main/services/ToneViewService.ts`) owns a dedicated `WebContentsView` over the Workbench
rectangle the page reports (`ToneViewElectron.ts` is the only Electron adapter). The view has its own session
partition, **no preload**, no Node integration, context isolation and a sandbox. It may navigate only to TONE3000's
https pages and the visit's callback URL; window-open follows the same allowlist; a tone is picked only from a
callback URL with a `tone_id`. Bounds come from the page (`hx:tone-view`, `ToneViewRequest`); the narrow preload
method is `hxApi.toneView`. Closing the view (renderer close, preset/block change, link loss) stops the existing
block preview through the `toneView` state transition (`toneViewClosed` → `tray {do:"end"}`).

The Workbench TONE3000 view carries the in-app entry (`ToneViewPanel`): open/close and the view state. A picked tone
is routed through the existing tone flow (`ToneSession.pickTone` → same lookup, download, library and Floor path;
`tone {do:"pick", toneId}` on the live session). The browser selection flow still exists for users who prefer it.

## Real gear names

`src/domain/backend/catalog/realGearNames.ts` ports the reference `real_names.csv` (533 model symbols) to the real
gear name and the Floor's own name. `gearDisplayName(symbol, helixName, choice)` shows the real name only with the
real-names choice; the Focus catalog model names and the Workbench `BlockFactsService.model()` use it.

## Pictures without the `.live.json` developer file

- **Look picture inputs.** `src/domain/backend/floorlook/floorLookInputs.ts` reads the Floor's own look state (scene
  ids, capture slots, model pictures, missing pictures) into the picture inputs a look needs — no developer file is
  needed to resolve them. `FloorLookService.pictureInputs()` uses it.
- **Sending pictures** still goes through the pinned tools and their readiness check (`FloorReadiness`); the app names
  the missing `.live.json` when a send needs it. Reading the Floor does not need it.

## Check for Updates

Help → Check for Updates reads the release feed in Main (`UpdateService`), offers only approved GitHub release links
and opens them in the player's own browser. See `docs/CHANGES.md`.
