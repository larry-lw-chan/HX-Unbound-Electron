# HX Edit Unbound — Architecture

This document maps the system architecture, design philosophy, process boundaries, data flows, and key architectural
decisions of **HX Edit Unbound**. For day-to-day agent commands and conventions, see [AGENTS.md](../AGENTS.md). For
user-facing guides, see [docs/README.md](README.md).

---

## 1. Architectural Philosophy

HX Edit Unbound is a **single, self-contained Electron desktop application** in strict TypeScript (`allowJs: false`)
for the Line 6 Helix Floor running [HX Unbound Floor](https://github.com/Suddl3/hx-unbound-floor) firmware.

Core principles:

1. **Strict Process & Layer Separation**: Electron's Main process, Preload bridge, Renderer UI, and Pure Domain logic
   are compiled with separate `tsconfig.*.json` projects and communicate only across typed contracts in `src/shared/`.
2. **Pure Domain Core**: `src/domain/` contains zero Electron, DOM, or filesystem imports. All I/O (USB, filesystem,
   audio, HTTP/OAuth, child processes) is injected through narrow port interfaces at the composition root.
3. **Offline-First & Hardware-Optional**: The app, demo session, and test suites run with no network and no physical
   Helix Floor. Network access is strictly opt-in (TONE3000 OAuth, Art-pack downloads, optional training-tools setup).
4. **Minimal Python Footprint**: All session state, USB MessagePort editing, catalog decoding, and `.hlx` conversion
   run in TypeScript. Python is restricted to two tightly scoped child-process roles:
   - The **NAM/audio sidecar** (`sidecar/nam/`) for PyTorch/NumPy/SciPy conversion, loudness measurement, A/B rendering,
     and model optimization.
   - The **pinned Floor tool** (`lib/hx-unbound-floor/`) for eMMC/RAM picture-store transfers (`floor_look.py`).
5. **Small, Composable Modules**: First-party TypeScript files enforce a 350-line ceiling (250 lines for services and
   app coordinators), 35-line function target, and maximum nesting depth of 2 (`npm run audit:shape`). Ceiling does not include comments.

---

## 2. System Topology & Process Map

```text
┌──────────────────────────────────────────────────────────────────────────┐
│                        Renderer Process (React 19)                       │
│  workbench.html / focus_view.html → app.tsx                              │
│  Workbench store (7 Zustand slices) + WorkbenchFacade + Services         │
│  Focus store (2 Zustand slices)                                          │
│  (No Node/Electron/fs; talks only via window.hxApi & hxapp://app)        │
└───────────────────────────────┬──────────────────────────────────────────┘
                                │ Typed IPC (hx:boot, hx:command, hx:live-status)
                                │ + Custom Protocol (hxapp://app for files/assets)
┌───────────────────────────────▼──────────────────────────────────────────┐
│                       Preload Process (src/preload/)                     │
│  contextBridge → window.hxApi (alias: window.hxWebview), window.hxToneKey│
└───────────────────────────────┬──────────────────────────────────────────┘
                                │
┌───────────────────────────────▼──────────────────────────────────────────┐
│                      Main Process (src/main/)                            │
│  Composition root: bootstrap.ts → Application                            │
│  IPC controllers (sender-verified) · AppProtocolService (CSP + sandbox)  │
│  TsDemoBootstrap (in-process DemoHost) │ TsLiveBootstrap (worker client) │
└──────────────────┬─────────────────────────────┬─────────────────────────┘
                   │                             │ Node worker_threads
                   │ stdio JSON-RPC              ▼
                   │               ┌───────────────────────────────────────┐
                   │               │   USB Hardware Worker (src/main/      │
                   │               │   workers/usb-hardware.worker.ts)     │
                   │               │   LiveSessionWorker + Hardware Lease  │
                   │               └──────────┬──────────────┬─────────────┘
                   │                          │ SharedArray  │ child_process
                   │                          │ Buffer       │ (under lease)
                   ▼                          ▼              ▼
┌────────────────────────────┐  ┌─────────────────────┐  ┌─────────────────────┐
│  NAM/Audio Sidecar         │  │ USB Transfer Worker │  │ Pinned Floor Tool   │
│  sidecar/nam/server.py     │  │ usb-transfer.worker │  │ lib/hx-unbound-floor│
│  + vendor/helix-lt-nam/    │  │ (async libusb I/O)  │  │ (floor_look.py)     │
└────────────────────────────┘  └─────────────────────┘  └─────────────────────┘
```

---

## 3. Layer Responsibilities

| Layer           | Location                | Responsibility                                                                                                                                                                                                                                                                                              | Prohibited                                                   |
| --------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| **Shared**      | `src/shared/`           | IPC channel names, IPC request/response maps, protocol commands/messages (`{name, value}` / `{type, ...}`), domain DTOs.                                                                                                                                                                                    | Side effects, Electron/Node/DOM imports.                     |
| **Domain**      | `src/domain/`           | Pure business logic: `workbench/` (chain geometry, layout rules, history, levels, library, presets) and `backend/` (catalog, HLX, IR/WAV, USB protocol, Demo/Live sessions, TONE3000).                                                                                                                      | Electron, DOM, `fs`, or direct hardware I/O.                 |
| **Main**        | `src/main/`             | Composition root (`bootstrap.ts`), window/menu lifecycle (`app/`), sender-checked IPC (`ipc/`), OS/hardware/sidecar adapters (`services/`), and USB workers (`workers/`).                                                                                                                                   | React/UI state, business rules that belong in `src/domain/`. |
| **Preload**     | `src/preload/`          | Typed `contextBridge` surface (`window.hxApi`, `window.hxToneKey`) and `webUtils.getPathForFile` for drag-and-drop file paths.                                                                                                                                                                              | Business logic, DOM manipulation, raw `ipcRenderer` leaks.   |
| **Renderer**    | `src/renderer/`         | React 19 + TSX UI for `workbench.html` and `focus_view.html`; provider-scoped Zustand stores (`src/renderer/workbench/store/` — 7 slices; `src/renderer/focus/store/` — 2 slices) with narrow selector hooks, `WorkbenchFacade` + services, CSS/CSV assets under `static/`, and images under `static/img/`. | Direct `ipcRenderer`, filesystem access, `window.__*` state. |
| **NAM Sidecar** | `sidecar/nam/`          | Self-contained newline-delimited JSON-RPC stdio worker + vendored `vendor/helix-lt-nam/` converter (`nam2ir.py`, SHARC helpers).                                                                                                                                                                            | HTTP serving, session state, USB preset editing, catalog.    |
| **Floor Tools** | `lib/hx-unbound-floor/` | Pinned git submodule providing `helix-floor/floor/auto/floor_look.py` for eMMC/RAM picture-store transfers.                                                                                                                                                                                                 | Direct edits in this repo (managed as a pinned submodule).   |

---

## 4. Key Architectural Decisions

### ADR-001: Single TypeScript Runtime with Slim Python Sidecar

- **Decision**: Retired the legacy Python session/HTTP backend (`lib/legacy/`) and moved all session, catalog, USB, and
  `.hlx` logic into strict TypeScript. Kept Python only for `sidecar/nam/` (ML/audio) and `lib/hx-unbound-floor/`
  (Floor eMMC transfers).
- **Rationale**: Eliminates localhost HTTP proxying, dual-runtime drift, and Python packaging complexity for core UI
  workflows while preserving PyTorch/NumPy/SciPy capabilities where TypeScript is not viable.

### ADR-002: Two-Worker USB Architecture (`usb-hardware.worker` + `usb-transfer.worker`)

- **Decision**: Live USB sessions run in `usb-hardware.worker.ts` (synchronous protocol logic) and delegate asynchronous
  `libusb` transfers to `usb-transfer.worker.ts` over a `SharedArrayBuffer` + `Atomics` handshake (`transferBuffer.ts`).
- **Rationale**: Keeps the Helix MessagePort protocol (`0x14`–`0x4f` editor/librarian opcodes) clean, sequential, and
  deterministic without blocking Electron's Main process event loop.
- **Worker lifetime**: The detection worker is kept alive until the live session has opened. Terminating the last worker
  that loaded the native `usb` addon makes Electron unload it while the process module cache still lists it, so the
  live session's transfer worker can no longer require it.

### ADR-003: Hardware Lease for Pinned Floor Tools

- **Decision**: When the user runs Floor look / Art-pack transfers (`send`, `look`, `status`, `plan`), `LiveFloorService`
  acquires a hardware lease that cleanly closes the USB editor session, spawns `floor_look.py` as a child process, and
  reopens the USB session upon completion—all while the Electron window stays open.
- **Rationale**: Replaces the old separate send window and app quit/relaunch handover, preventing USB interface
  contention with a single predictable lifecycle.

### ADR-004: Dual Transport — Typed IPC for Session, `hxapp://app` for Files & Assets

- **Decision**: Session boot, page commands, and 5-second live-status polling use typed Electron IPC (`hx:boot`,
  `hx:command`, `hx:live-status`). File routes (native import/export, library downloads, images, `/api/boot.js`) use the
  custom `hxapp://app` protocol served by `AppProtocolService` with path-traversal rejection and strict CSP.
- **Rationale**: Avoids serializing binary assets/images over IPC while keeping session messaging strictly typed and
  sender-verified.

### ADR-005: Vendored NAM Converter Inside the Sidecar

- **Decision**: The nine upstream `helix-lt-nam` converter files live under `sidecar/nam/vendor/helix-lt-nam/` with
  their `LICENSE`, and the optional runtime training clone (`helix-lt-nam-fit/`) sits beside `nam2ir.py` (gitignored).
- **Rationale**: Gives the repo a single NAM root (`sidecar/nam/`) so `server.py` resolves `DEFAULT_CONVERTER` relative
  to itself in both checkouts and packaged bundles, while keeping third-party provenance and upgrades isolated.

### ADR-006: Startup Layout & Session Boundary

- **Decision**: `SessionBase.bootMessages()` starts the Workbench in the `workbench` layout by default (with `classicplus`
  and `stage` available in-session). When no editable Helix is detected on USB (or HX Edit holds the interface, or
  `HX_UNBOUND_TS_DEMO=1`), the app falls back to the in-memory `DemoSessionService` and withholds hardware-only features
  (Levels, A/B Hear, optimizer/training, Floor transfers) with explicit notices.
- **Rationale**: Provides an immediately usable, predictable editor layout on launch and honest degradation without
  hardware.

### ADR-007: Modular Renderer Zustand Stores

- **Decision**: Each Workbench and Focus Mode page owns a factory-created Zustand store (`createWorkbenchStore`,
  `createFocusStore`) provided through a stable React Context whose value never changes reference. Workbench state is
  split into 7 typed slices (server, chain, inspector, layout, preset, views, overlay); Focus Mode into 2 (server, UI).
  Components subscribe with narrow selector hooks (`useWorkbenchStore`, `useFocusStore`), imperative services receive
  typed slice writers, and host `ServerMessage` events flow through one immutable `applyServerMessage` path. Per-store
  factory instantiation keeps tests and page mounts isolated.
- **Rationale**: Removes whole-tree `useReducer` re-renders during 60–120 Hz library drag and overlay updates, gives
  Workbench services synchronous typed access without module-level singletons, and replaces mutable server snapshots,
  `unknown` view-model fields and string-dispatched UI patches with explicit slice contracts.

---

### ADR-008: Managed Catalog Store and Capability Readiness

- **Decision**: HX Edit 3.82's reference data is imported once from a user-selected local resource folder into immutable
  generations under Electron's per-user `userData/catalog` folder. Main validates the allowlisted fixed-name files,
  records lengths and SHA-256 digests in a manifest, generates an application-owned Floor art map from managed metadata
  and bundled pictures, and atomically switches a small `state.json` record. A running session keeps the generation it
  opened; a later import is recorded as pending and adopted on restart. Capability readiness (Core, Live, `.hlx`,
  Floor Art) is derived from the valid snapshot. Native Main-process dialogs handle first-run import, the one-time
  legacy migration offer and the Catalog menu; the renderer gets no filesystem access. After a managed catalog is
  active, saved legacy paths, environment overrides and automatic discovery are ignored.
- **Rationale**: Removes the ongoing HX Edit dependency without redistributing Line 6 data, keeps failed or
  interrupted imports from damaging a working setup, and lets missing optional metadata affect only its capability.
  Synthetic fixtures exercise the whole store, import and migration flow without HX Edit or the network.

### ADR-009: Firmware Parity Rules Cross the Same Process Boundaries

- **Decision**: Firmware-reported capabilities, capture placement/numbering, migration and version plans,
  snapshot-amp plans, settings validation/recovery and metronome context guards live in pure modules under
  `src/domain/backend/firmware/`. Main owns the serialized `FirmwareOperationQueue`, capture-store transactions,
  migration files/execution, settings files and recovery planning. The hardware worker accepts only typed firmware
  requests, and the renderer consumes explicit operation/capability messages rather than treating an ask
  acknowledgement as success.
- **State**: The shared `PermanentCaptureService` now owns permanent placement for drops, library actions and
  TONE3000 Save/Replace. It reads the current capability and inventory, applies `planPermanentCapture`, and submits one
  validated intent through `FirmwareOperationService`. The worker uses the version-aware store adapter when the
  firmware reports a version region, the current Full layout for Full captures, or the existing User IR installer when
  the capability matrix requires an IR slot. Version-aware lists, Full uploads and replacement/removal preserve
  siblings and are confirmed only by a fresh read. Per-preset metronome support remains gated on the complete current
  capability and is not invented for this firmware. Hardware evidence for the new store writes is recorded separately
  in the feature verification file.
- **Rationale**: Keeping capability decisions and state transitions pure makes no-store, Full-only and all-kinds
  firmware profiles repeatable without hardware, while typed queue boundaries preserve one Floor owner and prevent a
  stale or unverified result from becoming a success claim.

### ADR-010: One Permanent Capture Path for Files, Library and Tray

- **Decision**: Preload resolves desktop paths only. `LibraryDialogService` reads each offered file once and reports
  unresolved paths as visible refusals instead of an empty success. Drop, library and TONE3000 entry points build a
  `PermanentCaptureRequest`; Main's `PermanentCaptureService` makes the single storage/number decision and submits an
  explicit worker intent. The worker accepts only bounded permanent/version/Full intents and checks the current
  connection, capability, layout and observed occupant again before writing. The pure
  [store/version and renderer contracts](../specs/003-complete-floor-transfers/contracts/store-version-and-full.md)
  and [transfer boundaries](../specs/003-complete-floor-transfers/contracts/transfer-and-renderer-boundaries.md)
  remain the normative details.
- **Result**: Drop outcomes are attached per file, renderer views show in-progress/unknown destinations as
  provisional, migration records use format 2, and an unknown transfer retains its attempted destination so a retry
  reads before allocating. The TONE3000 tray freezes the audition, target block, preset context and separate preview
  address; cleanup targets only that preview after the permanent placement is confirmed.
- **Metronome boundary**: `FirmwareCapabilities.metronome` is true only with the complete preset-owned capability.
  No per-preset wire encoding is added for the connected firmware.

## 5. Packaging & Runtime Boundary

In a packaged app (`dist/*.dmg` on macOS, `dist/*.exe` on Windows, AppImage/`.deb` on Linux):

| Artifact              | Checkout Path                   | Packaged Path                                                 | Purpose                                                                                             |
| --------------------- | ------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Main & Preload JS     | `build/main/`, `build/preload/` | Inside `app.asar`                                             | Compiled Electron main/preload processes                                                            |
| Built Renderer        | `build/renderer/`               | `Resources/renderer/`                                         | Vite-built HTML/JS/CSS served by `hxapp://app`                                                      |
| Unpacked Assets       | `src/renderer/`                 | `Resources/app.asar.unpacked/src/renderer/`                   | Pictures & metadata read by tools via `HX_EDIT_UNBOUND_RENDERER`                                    |
| Python Backend Bundle | `build/backend/` (staging)      | `Resources/backend/` (`Contents/Resources/backend/` on macOS) | `runtime/`, `sidecar/nam/` (incl. `vendor/helix-lt-nam/`), `lib/hx-unbound-floor/`, `manifest.json` |

**Python Interpreter Resolution** (`src/main/services/PythonRuntimeLocator.ts`):

1. Explicit `HX_EDIT_NAM_PYTHON` or `HX_EDIT_UNBOUND_PYTHON`
2. Bundled `runtime/` (`python-build-standalone` 3.13.7 installed via `uv` with `msgpack`, `Pillow`, `pyusb`,
   `libusb-package`, `numpy`, `sounddevice`, `soundfile`)
3. Checkout `.venv`
4. **Never** searches `PATH`.

Optional training packages (`torch`, `scipy`, `neural-amp-modeler`) are not bundled; they are downloaded on demand into
`<data-folder>/train-venv` or supplied via `HX_EDIT_NAM_TRAIN_PYTHON`.

The user-imported catalog is never a release asset: generations live under the per-user data root, and the
release-artifact check rejects packaging configuration that would bundle Line 6 catalog members or HX Edit reference
data. Linux is a fully supported test and packaging target (Ubuntu CI, `scripts/build-linux.sh`, AppImage/.deb) and
its package carries the same bundled Python runtime; its packaged smoke imports a synthetic fixture, removes the source
and restarts the app under a virtual display.

## 6. Standalone parity foundation (in progress)

The design record is `specs/001-standalone-feature-parity/` (spec, plan, tasks, contracts, data model).

- **Shared**: `src/shared/types/floor*.ts` and `src/shared/protocol/` carry the parity DTOs, action names and the
  `job`/`places`/`favourites`/`commandCenter`/`geq`/`updates`/`liveLook`/`toneView` messages. `LibraryChoice` also
  names the parity file-dialog kinds (backup, extract/restore, Helix files and favourites).
- **Domain**: `firmware/workerPlaceProtocol.ts` and `workerAuxProtocol.ts` are the runtime-validated request schemas;
  `floorplaces/` holds the backup plan/identity, restore plan/journal, outcome helpers and the restorable-settings
  classification, stored-place DTO guards/builders, the insert/move order planner, the copy clipboard and the
  ask tickets; `floorfiles/` holds the tone
  reuse wrapper, the `.hxb` AF6L container codec and the backup-content mapping (standard IDXH/GLOB/MNLS/L6Setlist
  blocks plus the app's IR, favourite and `hxu_*` meta blocks). The live
  session validates `places`/`backup`/`files` through `live/liveParityDispatch.ts` before they reach its parity port;
  the demo session mirrors that routing.
- **Main**: `services/floor/FloorJobService`, `FloorJobJournal`, `FloorWriteGuard`, `ReplacedContentStore`,
  `FloorPresetIndex`, `FloorIrIndex`, `FloorPlaceProtocol` (with `UsbPlaceDevice` over the editor librarian channel),
  `BackupJob`, `RestoreJob`, `ExtractBackupService`, `BackupFileStore`, `ParityBackupService` and the sender-checked
  `FloorJobIpcController`. `PresetPlaceService` and `PlaceParityPort` cover the stored-place Save As, copy/paste, insert/move,
  rename and ticket actions over an injected place port; `PresetPlaceOrdering` runs the order plan through the write
  guard with rollback. The auxiliary worker operations still return an explicit "not wired yet"
  refusal, and no parity port is injected into Application yet. `UserDefaultsStore` keeps the player's per-model
  parameter defaults in the app data folder (merged into `.hxb` backup meta by the codec); the live session's
  `liveDefaultActions` reset a block to its model defaults and save/use/forget those per-model defaults through a
  `LiveDefaultsPort`; `liveClipActions` copy/cut/paste chain blocks and clear all blocks, and
  `liveSnapshotClipActions` copy/paste snapshots through the `edit` action family; `liveBusClipActions` copy an
  input/output/split/mixer body onto the same kind of bus; `liveSelectionActions` selects
  several blocks and bypasses/removes them through the `several` family.
- **Aux tools and updates**: `domain/backend/flooraux/` holds the Command Center (24 positions), Global EQ (5 bands,
  mid gain) and Favourites (128 cap) rules; the live session's `liveCommandCenterActions`, `liveGeqActions` and
  `liveFavouriteActions` store and edit them as session state (`liveActionDispatch` routes the
  `commandCenter`/`geq`/`favourites` asks). `floorfiles/favFile.ts` is the HX Edit `.fav` and favourites JSON
  codec. `domain/backend/updates/releaseFeed.ts` parses the GitHub release feed, compares versions,
  filters links through `approvedReleaseUrl` and builds `updateError`; `services/UpdateService.ts` fetches it.
  The live worker answers the `updates` ask through `LiveWorkerUpdates` (open an approved page in the player's
  browser with the same allowlist) and receives the app version with its open options (`LiveWorkerBoot` holds the
  boot-message helper). `domain/backend/floorlook/liveLookState.ts` is the live-look state model (off / reading /
  onFloorSaving / upToDate / unsaved / unavailable) and its capability messages; the live worker now builds the
  `LiveLookService`/`LinkBridgeHost`/`FloorLiveSession` stack in `src/main/workers/LiveLookWorker.ts` and routes the
  `liveLook` ask. `domain/backend/firmware/captureVersionPlaces.ts` maps the one-number capture layout's
  version places (1..5), and `ampNumbers.ts` builds the one-number amp view from a store list.
  `capabilities.auxSupport` gates Command Center/Favorites/Global EQ on a current Floor identity.
- **Renderer**: `BackupService`/`JobService`, `BackupJobs`, `RestoreDialog`, the `job`/`places` fields of
  `ServerSnapshot`, and the backup File-menu entries. `UpdateDialog` shows the release answer from the Help menu's
  Check for Updates action. `CommandCenterView`, `GlobalEqView` and `FavoritesPanel` are hosted by the `AuxOverlay`
  over the Workbench, opened from the Workbench menu (Command Center…, Global EQ…, Favorites…); the store carries
  `updates`/`favourites`/`commandCenter`/`geq` fields and `auxPanel` selects the open panel.

The foundation is not wired end-to-end yet: the host-side backup action (reading the Floor, writing and verifying the
`.hxb`, and starting the restore dialog from the menu) remains open, so users cannot yet create a real whole-Floor
backup. The auxiliary worker operations still return an explicit "not wired yet" refusal, and no parity port is
injected into Application yet.
