# TODO — finish the HX Edit Unbound React renderer refactor

Status: **Phase 1–4 and the optional CSS phase are done. Phase 5 is still in
progress.** The old `workbench-controller.js` has been deleted and its remaining
logic lives in the transitional `src/renderer/workbench/runtime.js`, started by
`useWorkbenchRuntime`. That runtime still owns several DOM regions and a second
copy of the server state. The work below finishes that migration and removes the
runtime adapter.

This file is the handoff for the remaining work. Work in the order listed.
After every slice: update the guard tests, run all three verification commands,
and (at least after the slices called out below) run Electron against both
pages.

---

## What is already done

### Phase 1 — classic scripts and window globals

- Deleted `src/renderer/pane_controls.js`, `live-banner.js` and
  `demo-helpers.js`.
- Put formatting in `shared/controls/format.js` (`printf`, `positions`,
  `shown`, `wide`, `turn` take explicit catalog/param/value/slot-label
  arguments), drag/held values in `useParamDrag.js`, and controls in
  `ParamControl.jsx`.
- Replaced the banner with `shared/components/LiveBanner.jsx` +
  `shared/host/useLiveStatus.js`; mounted it in `app.jsx` when
  `window.__HX_BOOT__?.live`.
- Replaced the demo tone helper with `shared/components/DemoTonePanel.jsx`
  (`TONE3000 · demo selection`, `demoTone`, no `MutationObserver`), currently
  mounted through `Tone3000View`.
- Removed all classic `<script>` tags from both HTML shells, kept
  `<script src="/api/boot.js"></script>` and the module entry.
- Removed `CLASSIC_SCRIPTS` / `classicScripts()` from `vite.config.mjs`.
- Removed `Object.defineProperties(window, …)` and all
  `window.workbenchReceive` / `window.focusReceive` assignments.

### Phase 2 — host bridge and state

- `shared/host/useHostBridge.js`: one bridge, listener cleanup, queued boot
  messages, stable `ask(name, value)` serialising
  `{name, value: value ?? null}`.
- `FocusContext.jsx` uses `useReducer` and owns catalog/state/dsp/look/floor,
  picker, Look panel, Look tabs, toast and visibility.
- `WorkbenchContext.jsx` has `useReducer` with `server` and `ui` state,
  `onServerMessage`, `ask`, `dispatch`, confirmation promise service and an
  `actions` ref for the transitional runtime. It is **not yet the only state
  owner** because `runtime.js` still keeps local copies of the same state.
- `app.jsx` has **no `flushSync`** and no page controllers. The bridge connects
  before `root.render`, and the page contexts register their receivers.

### Phase 3 — Focus view

- `FocusContext.jsx` and `FocusPage.jsx` drive header, chain strip, stage, deck,
  floor preview, picker and Look panel.
- `useGearCutout.js` owns the transparent cutout and picture fallback.
- `useFocusLook.js` holds the read-only look/scene/block helpers.
- `focus-controller.js` is gone.

### Phase 4 — floor packs

- `floor_packs/` pure modules remain framework-free and untouched:
  `words.js`, `cells.js`, `connection.js`, `packs-view.js`, `chip-view.js`.
- `shared/components/FloorPacks/ArtPacksView.jsx` and `FloorChip.jsx` render
  `packsView()` / `chipView()` and are used by the Focus Look panel and the
  Workbench Art-packs surfaces.
- `library_card.html` still gets its inline script from
  `nam_library.floor_packs_script()` by concatenation. **Do not** add React
  imports or DOM assumptions to those pure modules.

### Phase 5 — Workbench slices already migrated

- Shell feedback: `WorkbenchConfirm`, `Toast`, `StickyNote` and
  `WorkbenchFirmwareNote` are React-driven; their runtime DOM builders were
  removed. `confirmBox()` delegates to a promise-based React confirm dialog.
- Top bar: `PresetBar`, `SnapshotBar` (including inline rename), `PresetDropdown`,
  `AppMenu`, undo/redo, tempo, Save, Tuner, Editor/Focus switch.
- TONE3000 main view: `Tone3000View` renders the body and `DemoTonePanel`.
- Side rail and Classic+ Tools box: `Rail.jsx`; `drawRail()` dispatches a plain
  model and the runtime exposes `setView`.
- Drawers: Presets, Captures and IRs (`PresetDrawer`, `CaptureDrawer`,
  `IrDrawer`, shared `LibraryDrawer`). Drag/click still calls the existing
  `liftLibrary` through an actions bridge, but rows are React-rendered.
- PresetGrid full view: `PresetGridView.jsx`; search, hide-empty, setlist tabs,
  cards, pin, side chain, DSP, snapshots, Save/export.
- View header: `WorkbenchView.jsx` renders `#vhead` from a dispatched model;
  `#vbody` remains runtime-owned.
- Floor look **full** view: `FloorLookView.jsx` renders stage, scope tabs,
  background/picture, scenes, defaults, preset look and Art packs.
- Levels **full** view: `LevelsView.jsx` renders side controls, chart rows,
  offsets, scan/cancel/apply/undo and empty/waiting states.
- Picture picker: `WorkbenchPicturePicker.jsx` (body portal) replaces the
  imperative picker and uses the React confirm service for uploaded pictures.
- `KnobDefs.jsx` replaces the body `insertAdjacentHTML` SVG defs; the global
  `dragstart` guard moved into `WorkbenchPage`'s effect.
- Stage scene: `StageScene.jsx` renders both scene plates and cross-fades from
  context state.

### Phase 6 — CSS modularization

- `workbench.css` is now an ordered import sheet over
  `workbench/styles/{base,drawers,views,topbar,chain,inspector,picker,layouts}.css`.
- Import order preserves the original cascade; Vite produced the same Workbench
  CSS chunk size.
- Guard tests cover the stylesheet modules.

### Current verification baseline

```bash
npm run build
npm test                    # currently 70 pass
.venv/bin/python -m pytest -q --tb=short   # currently 522 pass, 23 skip, 50 subtests
```

Do not regress these. `git diff --check` should stay clean.

---

## Non-negotiable contracts

1. **Preload DOM hooks:** the top-bar Save button **must keep `id="save"`**;
   preload captures clicks on `#save` to run Export Preset JSON. The top-bar
   Tuner button **must keep `id="tuner"`**; preload triggers
   `document.getElementById('tuner').click()` for Workbench → Tuner.
2. Keep `window.hxWebview` and `window.__HX_BOOT__` contracts unchanged.
3. Keep `/api/boot.js` in both HTML files. There must be no classic helper
   scripts. `app.jsx` must not reintroduce `flushSync` or a page `init*` call.
4. Do **not** touch `src/renderer/legacy/`; those files stay for legacy guard
   tests and are excluded from Electron packaging.
5. Do **not** modify the pure `floor_packs/` view-model modules to import React
   or rely on the DOM. `nam_library.py` concatenates the files (including the old
   imperative builders) into `library_card.html`. React must use the
   `ArtPacksView`/`FloorChip` wrappers over `packsView()` / `chipView()`.
6. No external state library (no Redux, Zustand, MobX, etc.). React 19
   `useReducer` + Context + custom hooks only.
7. Server state and UI state stay separate in the page contexts. Host messages
   (`catalog`, `state`, `dsp`, `dspCosts`, `look`, `floor`, `library`,
   `session`, `tone`, `notice`, `options`) are server state; open drawers/views,
   active picker, rename input, confirm dialog and optimistic pending choices
   are UI state.
8. The live banner polls `/api/live` every 5 s and, after `changed`, reloads
   `/api/boot` and delivers every message through the React page receiver. On
   `__HX_BOOT__.live`, `<LiveBanner />` is mounted by `app.jsx`.
9. `DemoTonePanel` must stay declaratively inside the TONE3000 view when
   `window.__HX_BOOT__?.demo` is true.

### Source-text guard tests to update in lockstep

- `test/renderer.test.js`
- `lib/legacy/tests/test_ui_layout.py`
- `lib/legacy/tests/test_workbench_demo.py`
- `lib/legacy/tests/test_workbench_live.py`
- `lib/legacy/tests/test_version_on_block.py`
- `lib/legacy/tests/test_version_knobs.py`

Many Python tests read exact snippets from `workbench/runtime.js` today. When a
slot moves to a React component, move the assertion with it and add a source or
behaviour guard where it protects an actual contract.

---

## Original target directory (with current status)

```text
src/renderer/
├── app.jsx                                      DONE
├── shared/
│   ├── host/
│   │   ├── useHostBridge.js                     DONE
│   │   └── useLiveStatus.js                     DONE
│   ├── controls/
│   │   ├── format.js                            DONE
│   │   ├── useParamDrag.js                      DONE
│   │   └── ParamControl.jsx                     DONE
│   └── components/
│       ├── LiveBanner.jsx                       DONE
│       ├── DemoTonePanel.jsx                    DONE
│       ├── ConfirmDialog.jsx                    DONE
│       ├── Toast.jsx                            DONE
│       └── FloorPacks/
│           ├── ArtPacksView.jsx                 DONE
│           └── FloorChip.jsx                    DONE
├── focus/
│   ├── FocusContext.jsx                         DONE
│   ├── FocusPage.jsx                            DONE
│   ├── hooks/
│   │   ├── useGearCutout.js                     DONE
│   │   └── useFocusLook.js                      DONE
│   └── components/{FocusHeader,FocusChainStrip,FocusStage,FocusDeck,
│                   FocusFloorPreview,FocusPicker,FocusLookPanel}.jsx  DONE
└── workbench/
    ├── WorkbenchContext.jsx                     DONE
    ├── WorkbenchPage.jsx                        DONE
    ├── logic/                                   KEEP PURE (existing modules)
    ├── hooks/
    │   ├── useChainDrag.js                      SCAFFOLD — wire to the board
    │   ├── useSaveFlow.js                       SCAFFOLD — wire to save flow
    │   ├── useRename.js                         SCAFFOLD — wire to renames
    │   ├── useSetlistBrowse.js                  SCAFFOLD — wire to setlists
    │   └── useWorkbenchRuntime.js                TRANSITIONAL — remove
    └── components/
        ├── topbar/{WorkbenchHeader,PresetDropdown,SnapshotBar,AppMenu,
        │           PresetBar}.jsx               DONE
        ├── chain/{WorkbenchBoard,DspPath,BlockTile,SplitJoinNode}.jsx
        │                                             TODO (still runtime)
        ├── chain/StageScene.jsx                  DONE
        ├── inspector/{WorkbenchInspector,BlockControls,EndpointPicker,
        │              BypassTab,SnapshotTab,ClassicEditArea}.jsx
        │                                             TODO (still runtime)
        ├── picker/ModelCapturePicker.jsx          TODO (exists, unused)
        ├── drawers/{WorkbenchSide,Rail,PresetDrawer,CaptureDrawer,IrDrawer,
        │            LibraryDrawer}.jsx            DONE
        ├── views/PresetGridView.jsx               DONE
        ├── views/FloorLookView.jsx                FULL DONE / half TODO
        ├── views/LevelsView.jsx                   FULL DONE / half TODO
        ├── views/LibraryView.jsx                  TODO (still runtime)
        ├── views/Tone3000View.jsx                 main + demo DONE / tray TODO
        ├── WorkbenchFirmwareNote.jsx               DONE
        ├── WorkbenchTool.jsx                      TODO (still runtime half views)
        ├── WorkbenchView.jsx                      header DONE / vbody runtime-owned
        └── extra: WorkbenchConfirm.jsx, KnobDefs.jsx,
            WorkbenchPicturePicker.jsx              DONE
```

The original target did not list these extra files, but they are part of the
current implementation and should be kept: `FallbackImage.jsx`, `StickyNote.jsx`,
the `workbench/styles/` feature sheets, and `workbench/runtime.js` (transitional;
must be removed at the end).

The old `workbench-controller.js` and `focus-controller.js` are gone. Do not
reintroduce them.

---

## Remaining Phase 5 work

### R1. NAM library full-screen view (next; largest)

Convert `workbench/components/views/LibraryView.jsx` from its current stub into
the real React view and remove the matching DOM builders/data-only work from
`runtime.js`.

Still runtime-owned today:

- `drawLibrary()`, `libTabs()`, `libSide()`, `libRows()`, `libPicture()`,
  `libFromWords()` / date helpers;
- `drawFloorSlots()`, `slotFacts()`, `slotUseWords()`, `preview128()`,
  `workbenchFreeRanges`/slot-counting UI, selection/clearing state;
- library dialogs and offers: `libFloorActions`, `libVersions`,
  `chooseLighter`, `chooseLayers`, `offerTools`, `askClear`, `askClearUnused`,
  `ask128`, and the Versions/Optimize dialogs they create;
- the captured-picture picker is already React (`WorkbenchPicturePicker`), use
  it instead of recreating the modal.

What the React view must cover:

1. `libTabs()`: **Captures | Floor slots** (demo mode says “Demo slots”).
2. Capture tab:
   - header: search (raw text + case-insensitive query), sort, Pictures/List
     layout toggle, “Find more on TONE3000”, “Import .nam files ▾” menu
     (`choose` asks with kind `nam`/`namFolder`);
   - left filters with counts: all / on the Floor / only on this PC, gear,
     instrument, and the slot-use meter;
   - capture cards or list rows, selected row highlight, thumbnails and
     `FallbackImage` fallbacks;
   - detail side: hero/picture picker, name, date, gear + instrument selects,
     source/open page, Floor slot state, Floor actions, versions, export and
     delete confirmation via the React confirm service;
   - library trouble/empty states and clear-selected/unused-version controls.
3. Floor slots tab:
   - all 128 slot facts, used/empty grouping/ranges, per-slot selection/clear,
     counts and the selected-clear question;
   - preview slot 128 strip, preview ownership/left-behind states, clear logic;
   - all actions must continue to use the existing `library` / `clear` /
     `choose` asks and the `preview128` / `workbench*` helpers.
4. Keep the imported-library and TONE3000 refresh flows intact.

Actions needed from React will be many. Follow the pattern used by
`PresetGridView`, `FloorLookView` and `LevelsView`: build a plain model in the
runtime helper, expose small functions through `actions.current`, mount a
dedicated React root (or, after the final state cleanup, consume
`WorkbenchContext` directly). **Do not let the runtime and React both mutate the
same React-managed subtree.**

Acceptance: no `drawLibrary` / `drawFloorSlots` DOM builders remain, the
LibraryView tests move to the component, and both tabs work in Electron.

### R2. Inspector, block controls, endpoint picker and model/capture picker

Still runtime-owned:

- `drawPanel()`, `card()`, `control()`, `fill()`, `sliderRow()`, `editParams()`,
  `bypassView()`, `snapshotView()`, `drawEdit()`, `editTabs()`,
  `drawEndpointPicker()`, `drawPicker()`, `pick*()` helpers, `drawAdding()`,
  `openPicker`/picker state and lined/replaced choice state.
- The placeholder files to fill: `WorkbenchInspector.jsx`,
  `BlockControls.jsx`, `EndpointPicker.jsx`, `BypassTab.jsx`,
  `SnapshotTab.jsx`, `ClassicEditArea.jsx` and
  `picker/ModelCapturePicker.jsx`.

Requirements:

- selected-block card: picture, kind/status, power/bypass, remove, pending
  replace/swap line, capture line with NAM-library link;
- Controls tab using `ParamControl` / `useParamDrag`, including switch, dial,
  list select, sliders in Classic+, Sync, defaults, keyboard/wheel/drag;
- Bypass/controllers tab and Snapshot values tab (currently DOM-heavy, with
  several assignment/edit states);
- endpoint picker and input/output choosing;
- Classic+ Edit area and its block picker;
- add/replace picker with search, category/kind tabs, NAM captures, fit/DSP
  rationale, lining up a choice, double-click/Enter replace, “Replaced …”
  feedback;
- preserve the Workbench snapshot `pull`/`snapHeld` state and the HX Edit
  `set` phases.

The picker is a good candidate to migrate immediately after Library because its
state feeds the inspector. Keep the existing pure `workbench/logic/*` decision
functions.

### R3. Signal-chain board and stage/dock layout

Still runtime-owned:

- `drawChain()`, `drawPath()`, lane/position geometry, picture/tag placement;
- `WorkbenchBoard.jsx` (currently an empty shell), `DspPath.jsx`,
  `BlockTile.jsx`, `SplitJoinNode.jsx`;
- `StageScene` is React now, but the stage header and stage lane/layout builder
  (`stageHead`, `syncStage` header parts and `drawPath` stage branches) still
  create DOM;
- drag-and-drop: `liftBlock`, `liftNode`, `fitsOn`, lane branch/spot feedback,
  block move/split/join asks and preview banner/stage handling;
- `useChainDrag.js` is only a scaffold and must become the real pointer/drag
  hook used by the board.

Keep:

- two paths (DSP 1 / DSP 2), lane B, split and mixer positions,
  inputs/outputs, `+` add spots, pending additions, selection/pick hold;
- stage layout: gear stand, path slots, drag targets, preview banner;
- the pure geometry/layout rules in `workbench/logic/chain.js`, `layout.js`
  and friends.

Acceptance: React owns block tiles/paths and drag state; `useChainDrag` is
actually used; no `drawChain`/`drawPath` DOM builder remains.

### R4. Half-view tools, mini-chain, Tone tray, and tool-card shell

Still runtime-owned:

- `drawFrames()` half-view path and `#toolCard`: half `look` / `level` views
  still use the old imperative `lookStage(false)` / `lookPanel()` and
  `drawLevels()` half branch;
- full-view Look and Levels are React, but the half versions need the React
  models/components (either extend `FloorLookView`/`LevelsView` with a half
  mode or add a dedicated half component);
- `drawMini()` fills a React-created empty `.mini` div from the view header;
  the mini-chain should become React child content driven by context;
- `drawTray()` still owns the TONE3000 tray and it is **not** inside
  `Tone3000View` yet. Move the tray and its current/preview state into the
  React view; keep the existing `tone`/`tray` asks;
- `WorkbenchTool.jsx` is still only the imperative `#toolCard`/`#toolBody`
  shell. It becomes the React half-view shell after the half look/levels work;
- `WorkbenchView.jsx` now owns the view header, but `#vbody` is still runtime
  owned for remaining views. Remove that last `vbody` DOM ownership as the R1
  and R4 slices land.

### R5. Remaining overlays, popovers and dialogs

These still create body/overlay DOM directly and should move to React
components/portal state (use the existing `Toast`, `StickyNote`, `ConfirmDialog`
and `WorkbenchPicturePicker` as the pattern):

- the unsaved-preset leave dialog (the `.modal` with Stay/Don't save/Save then
  load);
- `libFloorActions` / `libVersions` / `chooseLighter` / `chooseLayers` /
  `offerTools` dialogs (overlaps R1);
- `askClear`, `askClearUnused`, `preview128` clear confirmation (overlaps R1);
- picker/endpoint/placement sheets (overlaps R2);
- the top-menu click guard currently uses a `MutationObserver` on `document.body`
  to notice `.modal`/`.sticky`; replace that observer with React state/context
  so docked tool windows still step aside for questions, but without DOM
  observation;
- review any remaining `document.createElement`, `replaceChildren`,
  `innerHTML`, `insertAdjacentHTML` in Workbench paths. Runtime tool-window
  placement (`syncTool`/`frameRect`) may stay imperative because it talks to the
  native window, but its page-side markup and menu-open checks must be state
  driven.

### R6. Finish state ownership and delete `runtime.js`

After the slices above:

1. Remove the duplicate `let catalog, state, dsp, …` copies from `runtime.js`.
   `WorkbenchContext` must be the single owner of server and UI state.
2. Remove the transitional `actions.current` bridge and all dedicated React
   roots. Components consume `useWorkbench()` (or a narrower context/hook).
3. Replace the scaffold hooks (`useChainDrag`, `useSaveFlow`, `useRename`,
   `useSetlistBrowse`) with the real state logic currently embedded in the
   runtime and use them from the feature components.
4. Delete `workbench/runtime.js` and `workbench/hooks/useWorkbenchRuntime.js`;
   remove the runtime import/`useWorkbenchRuntime` call from `WorkbenchPage`.
5. Search for leftovers before calling Phase 5 done:

   ```bash
   grep -RIn --exclude-dir=legacy -E \
     "workbench-controller|workbench/runtime|useWorkbenchRuntime|\
      window\.(catalog|state|ask|slotLabel|workbenchReceive|focusReceive)|\
      Object\.defineProperties\(window" src/renderer
   ```

   There should be none outside historical comments/tests that intentionally
   guard the old contract.

---

## Test and documentation work, in the same commits

- For every slice above, move the old source-text guard from
  `workbench/runtime.js` to the new component or delete a guard that only
  protected dead imperative plumbing. Keep real contracts guarded.
- Add a behaviour guard for each new view (the Node suite is cheap; Python
  tests cover the page/CLI/Floor contracts). The six guard files are listed
  under “Source-text guard tests to update in lockstep”.
- Do not weaken the `floor_packs` compatibility tests in
  `lib/legacy/tests/test_library_import.py` or the pure-module guard.
- Update `docs/FRONTEND.md` when the Workbench runtime is finally removed
  (remove “transitional runtime adapter” wording) and add a `docs/CHANGES.md`
  entry.
- Keep `AGENTS.md`/README architecture notes accurate if they mention the
  removed runtime.
- CSS modularization is already done. If new component-local files are added,
  follow the existing `workbench/styles/*.css` pattern or import a new style
  file in the same ordered sheet; do not reintroduce inline style blocks.

---

## Finish verification (required)

Run from the repository root after the final slice and after every phase-sized
checkpoint:

```bash
npm run build
npm test
.venv/bin/python -m pytest -q --tb=short
```

Expected baseline (update counts only when tests are deliberately added):

```text
Node:   70 pass
Python: 522 passed, 23 skipped, 50 subtests passed
```

Then launch Electron (`npm start`) and verify **both** `/` Workbench and `/focus`
Focus View:

- no console/runtime errors;
- knob drag works (Focus deck and Workbench inspector);
- preset next/previous and row selection work;
- Workbench layout switching (Workbench, Classic+, Rig on stage) works;
- Art packs render in both views;
- Workbench Save/Tuner keep the preload `#save` / `#tuner` hooks;
- Focus stage, picker, Look panel and Floor preview still render.

In an agent sandbox where Electron cannot write the normal user-data folder,
launch with a temporary `HOME`/`--user-data-dir` and `--no-sandbox`; this is a
test-environment workaround, not a product change. Clean up scratch profiles,
scripts, screenshots, `.pytest_cache` and created `__pycache__` directories
afterwards, then run `git diff --check` and review `git status`.

---

## Architect’s six-phase brief, condensed

These are the original requirements that still govern the remaining work:

1. **Phase 1 — eliminate classic scripts/globals.** Convert `pane_controls.js`
   to ES modules; extract pure formatting into `format.js` (explicit
   catalog/param/value/slotLabel args); extract held/drag tracking; convert
   `live-banner.js` to `LiveBanner` + `useLiveStatus`; convert
   `demo-helpers.js` to `DemoTonePanel`; remove classic scripts from HTML and
   the Vite copy plugin; keep `/api/boot.js`. **Done.**
2. **Phase 2 — host bridge and page contexts.** `useHostBridge` subscribes and
   cleans up, exposes stable `ask`; use standard `root.render` (no `flushSync`);
   separate server messages from UI state with `useReducer`. **Done.**
3. **Phase 3 — migrate Focus first.** `FocusContext` holds catalog/state/dsp/
   look/floor/picker/look/toast/ask; all Focus regions become components;
   delete the Focus controller. **Done.**
4. **Phase 4 — React floor-pack wrappers.** Keep pure modules untouched and
   `library_card.html` concatenation intact; render `ArtPacksView` /
   `FloorChip` from `packsView` / `chipView` in the React app. **Done.**
5. **Phase 5 — break up the Workbench controller feature-by-feature**:
   1. shell/Toast/FirmwareNote/ConfirmDialog — **done**
   2. top bar/menus/useRename/useSaveFlow — **mostly done; hooks still to wire**
   3. rail/drawers — **done**
   4. full views Presets/FloorLook/Levels/Library/Tone3000 — **Presets,
      full Look, full Levels, Tone main done; Library and Tone tray remain**
   5. inspector/picker — **TODO**
   6. chain board/stage/useChainDrag — **stage scene done; board TODO**
   7. delete controller and remove `initWorkbench`/`initFocusView` from
      `app.jsx` — **controller deleted and app init removed; the transitional
      runtime still has to be deleted after slices 4–6**
6. **Phase 6 — CSS modularization (optional follow-up).** Split
   `workbench.css` by feature and import via Vite. **Done.**

Hard contracts from the brief:

- `#save` and `#tuner` IDs; `window.hxWebview` and `window.__HX_BOOT__`.
- Do not touch `src/renderer/legacy/`.
- The six guard test files above update in lockstep.
- After Phases 1, 3, 5 (and after the final cut), launch Electron and verify
  both pages, knob drags, preset switching, layout switching and Art packs.
- Every phase must leave the app working and all tests green.

The target directory is the tree above. The only additions are the helpful
extra shared components and style modules already present; the only extra
renderer file that must disappear is the transitional `workbench/runtime.js`.

---

## Handy details from the migration so far

- `WorkbenchContext` exposes `server`, `ui`, `dispatch`, `ask`, `bridge`,
  `onServerMessage`, `confirm`, `answerConfirm` and `actions` (ref).
- `useOptionalWorkbench()` returns null outside the provider; used by
  components mounted in dedicated React roots (`Tone3000View`, `PresetGridView`,
  `FloorLookView`, `LevelsView`, etc.).
- Mounted standalone roots must be unmounted (and their host removed) on view/
  drawer transitions; see `unmountPresetGrid`, `unmountLookView`,
  `unmountLevelsView`, `unmountPresetDrawer`, `unmountLibraryDrawer`,
  `unmountTone`.
- A runtime that mutates children of a React-managed node breaks React’s
  reconciliation (the earlier SnapshotBar rename attempt left stale input
  nodes). Either finish the whole mutation in React or leave the node runtime
  owned; never mix the two.
- Be careful with `const` initialisation order inside `initWorkbench`:
  actions assigned near the top must use closures. E.g. `floorAsk` is declared
  later; assigning it directly caused a TDZ error. Use a wrapper closure.
- `drawFrames()` dispatches the view header via `dispatchViewHeader`; do not
  read `.sub` before React commits. All three former DOM sub updates were
  replaced with dispatches.
- Do not let full-view React UI branch after an “empty/waiting” fallback that
  replaces `#vbody`; handle the full branch first (this was fixed for Levels).
- The CSS import order in `workbench.css` preserves the old cascade; do not
  reorder it without visual verification.
