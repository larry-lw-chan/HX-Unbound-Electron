# TODO — Workbench React refactor: COMPLETE

The remaining Phase 5 work described in the previous handoff has been executed. `src/renderer/workbench/runtime.js`
and `hooks/useWorkbenchRuntime.js` no longer exist. `WorkbenchContext` starts the Workbench engine once, and every
Workbench region renders from context models as a normal React component. No dedicated React roots, `actions.current`
bridge, classic script, window global or `MutationObserver` remain in the Workbench path.

## What was completed

- **R1 — NAM library and Floor slots.** `LibraryView` now renders captures and the Floor/Demo slots tabs, filters and
  counts, the slot-use meter, pictures/list layouts, details, Floor actions, versions, export/delete, clear/unused
  dialogs, slot-128 handling, previews, lighter/layers/tools dialogs, import menu and TONE3000 links. The old
  `drawLibrary`, `drawFloorSlots`, `libSide`, `libVersions`, `libFloorActions`, `askClear*`, `preview128` and their
  DOM builders are gone.
- **R2 — Inspector and picker.** `WorkbenchInspector`, `BlockCard`, `BlockControls`, `EndpointPicker`, `BypassTab`,
  `SnapshotTab`, `ClassicEditArea` and `ModelCapturePicker` cover the selected block, controls via
  `ParamControl`/`useParamDrag`, bypass/controller state, snapshot values, input/output endpoints, Classic+ Edit area,
  model/capture picker and the line-up/replace flow. The old `drawPanel`, `card`, `control`, `fill`, `bypassView`,
  `snapshotView`, `drawPicker`, `drawEndpointPicker`, `drawEdit` and their DOM builders are gone.
- **R3 — Signal chain.** `WorkbenchBoard`, `DspPath`, `BlockTile`, `SplitJoinNode`, `StageScene` and `useChainDrag`
  render both paths, placeholders, splits/mixers, IO, preview banner, stage header, lane-B drops and block/node moves.
  The old `drawChain`, `drawPath`, `liftBlock`, `liftNode`, `laneBranch`, `previewBanner`, `flowHead`, `stageHead`
  builders are gone; dragging uses the React hook and pointer APIs.
- **R4 — Half views, mini-chain, TONE3000 tray, tool shell.** `FloorLookView` and `LevelsView` support half and full
  modes; `WorkbenchTool` renders the context tool card and body; `WorkbenchView` renders the mini-chain; `Tone3000View`
  owns the tray. The old look/level DOM branches, `drawMini`, `drawTray` DOM builder and generic half card builder are
  gone.
- **R5 — Dialogs/overlays.** The unsaved-preset leave question is `WorkbenchLeaveDialog` with context state; the
  previous body-appended dialogs moved into their views. Overlay awareness for the docked TONE3000 window is driven by
  context state instead of a `MutationObserver` on `document.body`.
- **R6 — State ownership and cleanup.** `WorkbenchContext` owns the provider-level server/UI store and starts
  `engine.js` exactly once. The engine publishes view models into `ui` (`board`, `inspector`, `lookView`, `levelsView`,
  `libraryView`, `toneView`, `view`, `tool`, `mini`, `drawer`, `presetDrawer`, `presetGrid`), and components consume
  `useWorkbench()`. `actions.current` and all dedicated roots are gone. The four scaffold hooks are now context-backed
  and used (`useChainDrag` by the board, `useSaveFlow` by the header, `useRename` by the preset bar,
  `useSetlistBrowse` by the preset dropdown). `runtime.js` and `useWorkbenchRuntime.js` were deleted.
- **Guards and docs.** The six guard files were updated: `test/renderer.test.js`, `test_ui_layout.py`,
  `test_workbench_demo.py`, `test_workbench_live.py`, `test_version_on_block.py`, `test_version_knobs.py`.
  `docs/FRONTEND.md`, `docs/CHANGES.md` and `AGENTS.md` now describe the engine/context architecture.

## Non-negotiable contracts kept

1. Top-bar Save keeps `id="save"`; Tuner keeps `id="tuner"`.
2. `window.hxWebview`, `window.__HX_BOOT__` and `/api/boot.js` are unchanged.
3. `src/renderer/legacy/` is untouched.
4. Pure `floor_packs/` modules stay framework-free and `library_card.html` inline concatenation is intact.
5. No external state library: React 19 `useReducer` + Context + hooks only.
6. Server messages and UI state stay separated in the context; `LiveBanner`/`DemoTonePanel` behavior is unchanged.

## Verification

```bash
npm run build
npm test                    # 70 pass
.venv/bin/python -m pytest -q --tb=short   # 522 passed, 23 skipped, 50 subtests
git diff --check            # clean
```

Electron smoke was run against the isolated demo harness on both `/` and `/focus`: chain, inspector, inspector and
Focus knob drags, preset next/previous and row selection, layout switching (Workbench, Classic+, Rig on stage), Floor
look half/full and Art packs, NAM library / Demo slots, TONE3000 view and tray, mini-chain, and the Focus stage / Look
panel / Floor preview. No runtime/console errors were seen.

## Follow-up: remaining R5/R6 gaps closed

- The provider's server snapshot is now the single owner. `WorkbenchContext` updates it from each host message before
  the engine runs; the engine receives that object and has no local `catalog`, `state`, `dsp`, `options`, `costs`,
  `look`, `lib`, `toneStatus`, `toneTray`, `pins`, `usage`, `previews`, `floorSnapshot` or `visible` copies. The
  reducer keeps the UI/view state and bumps a server version so React renders the updated snapshot.
- The tuner is `components/Tuner.jsx` plus `hooks/useTunerAudio.js` and `tuner-audio.js`; it opens from context state
  and owns the Web Audio stream in its effect. The old body-appended tuner markup is gone.
- The library drawer drag uses context state (`ui.libraryDrag`): the board renders the ghost, drop targets and
  off-path/lifted classes, and the engine only computes the target from element geometry. The old DOM class writes
  and body-appended ghost are gone.
- `WorkbenchPage` derives the `.app lay-*`, `full`, `half` and `with-drawer` classes from the context view, and
  `#app` is a plain height-setting React root. The TONE3000 timeout now publishes `ui.toneOpenError` and the view
  renders its retry control; the engine no longer writes into the view's `.waiting` element.
- Removed the unreachable DOM builders and the leftover `gather`, `image`, `el` helpers and no-op unmount stubs. The
  engine now only reads DOM geometry (`getBoundingClientRect`, `elementFromPoint`) for sizing, drag hit-testing and
  native tool placement; it does not create or mutate page markup.
- An isolated demo Electron run after the cleanup checked `/`, `/focus`, tuner open/close (an audio-denial path),
  all three layout switches, a capture drag-and-drop onto a free slot and preset next/previous, with no console errors.

## Notes

- `engine.js` is the page's command model, not a DOM controller. Its remaining page reads are geometry/hit-testing
  and native-window placement; the tuner audio and drag feedback are React components/state.
- The original architect brief and pre-refactor handoff remain available in git history (`TODO.MD` before this
  completion record).
