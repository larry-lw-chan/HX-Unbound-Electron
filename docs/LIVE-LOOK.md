# Live look, the embedded TONE3000 view and the other Floor extras

This note describes the HX Unbound extras that stand apart from the HX Edit parity set: a look change
shown on the Floor at once, TONE3000 inside the app, pictures sent without the developer `.live.json`, real gear
names, and Check for Updates. The reference designs are the standalone's `LIVE_LOOK.md`, `LINK_SHARING.md` and
`GEAR-PICTURES.md`.

## Live look

A look change (category scene, background, preset background or capture picture) goes to the Floor's screen at once:
no Save, no Send, no Apply. The look is then saved to the Floor's card in the background, and the status chip shows
**On your Floor · saving** until the save is done, then **Floor up to date**.

- **Capability gate.** A live look is enabled once `LiveToolBridge` is listening to relay its shared-link socket. If
  no bridge can be opened, the firmware's `bridgePort` and `liveLook` flags still explain why it is unavailable. A
  Floor without the pinned `floor_look.py` is told the same; the existing Apply path keeps working and nothing is
  faked.
- **Main process.** `LiveFloorService.lookRecord()` builds the look store from the session's captures, pictures and
  look settings. `src/main/services/floor/LinkBridgeHost.ts` reports the bridge capability (`available`,
  `no-bridge-port`, `busy`, `lost`) and owns the one persistent worker session; a hardware lease releases it before it
  takes the device. `FloorLiveSession.ts` runs the pinned `floor_look.py live --input … --record … --json` as that
  persistent child and forwards its events. `LiveLookService.ts` writes the store, turns a look change into its own
  input file and a `look` request, follows the worker's answers and emits the `liveLook` message.
  `liveLookProtocol.ts` (domain) holds the line protocol and the state transitions; `LiveLookWorker.ts` uses the
  session-built store, opens `LiveToolBridge.ts` for the tool's socket and queues a live change after a `look`
  change; `LiveLookCatalog.ts` supplies the HX Edit resource layout its model map reads.
- **State.** `src/domain/backend/floorlook/liveLookState.ts`: `off`, `reading`, `onFloorSaving`, `upToDate`, `unsaved`
  and `unavailable(reason)`. `liveLookChip` and `liveLookCloseWarning` give the chip words and the close warning;
  `liveLookTakesChanges` says whether a look change goes the live path.
- **Workbench.** The server snapshot carries `server.liveLook`; `FloorLookService` exposes the chip, the close warning
  and the live-path test; `LiveLookChip` (in `WorkbenchView`) shows the chip and the unavailable reason. The Floor
  look page shows a “Turn on live look” control when the state is off or absent.
- **Closing.** Closing with a look change the Floor has not saved warns (`liveLookCloseWarning`); when the live look was
  on, `LiveLookService.close()` returns the saved look to put back on the Floor's screen.

**Hardware status.** The live worker builds `LiveLookService` over `LinkBridgeHost`/`FloorLiveSession`, builds its
store through `LiveFloorService.lookRecord()`, and routes the `liveLook` ask (`{what:"enable"|"change"|"close"}`; an
optional record remains for tests). `LiveToolBridge.ts` serves the tool's socket and relays transport frames on
host ports `0x10F0–0x10F3` to bridge port `0x03F1` over the editor's shared USB link; `LiveLookCatalog.ts` lays out
the Helix.sym, HX_ModelCatalog.json and icon names the tool's art map reads. On the connected Helix Floor, “Turn on
live look” reached `upToDate`; a change to the Wah block's scene reached `onFloorSaving` and then `upToDate`; the
change back to “Studio Desk” also saved and returned `upToDate`; and `liveLook close` returned to `off`. The store,
launch, socket framing and service are also covered by `floor-parity-live-tool-bridge`,
`floor-parity-live-look-service`, `floor-parity-bridge-spike` and `floor-parity-live-look-worker`. The initial read
is slower through this relay than the standalone's quoted timings; measure a bridge-capable unit before relying on
them.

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
