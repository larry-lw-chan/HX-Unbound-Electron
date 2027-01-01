// The Workbench facade: wires the pure domain logic and OOP services into the React page. It is the only place in
// the renderer that talks to the preload host's actions and turns the server's messages into service calls.

import { workbenchSetlistName } from "../../domain/workbench";
import { createParamTools } from "../shared/controls/useParamDrag";
import type { ParamShape } from "../shared/controls/useParamDrag";
import { tabDot } from "../floor_packs/index";
import { BlockFactsService } from "./services/BlockFactsService";
import { ChainService } from "./services/ChainService";
import type { ChainPicking } from "./services/ChainService";
import { FloorLookService } from "./services/FloorLookService";
import { HistoryService } from "./services/HistoryService";
import { InspectorService } from "./services/InspectorService";
import { LevelsService } from "./services/LevelsService";
import { LibraryService, type LibraryRow } from "./services/LibraryService";
import { LayoutViewService } from "./services/LayoutViewService";
import type { DrawerKind } from "./services/LayoutViewService";
import { PresetNavigationService } from "./services/PresetNavigationService";
import { createServerReader } from "./store/workbenchStore";
import { createWorkbenchWriters } from "./store/writers";
import type { WorkbenchStoreApi } from "./store/types";
import { Tone3000Service } from "./services/Tone3000Service";
import { bindWorkbenchActions } from "./WorkbenchActionBindings";
import { createWorkbenchAskTracker } from "./WorkbenchAsks";
import { bindBoardResize, bindWorkbenchEvents, startWorkbenchTimers } from "./WorkbenchFacadeEvents";
import type { WorkbenchEventDeps } from "./WorkbenchFacadeEvents";
import { createBlockPicker } from "./WorkbenchFacadePicker";
import { renderWorkbench } from "./WorkbenchFacadeRender";
import type { WorkbenchRenderDeps } from "./WorkbenchFacadeRender";
import { createWorkbenchReceiver } from "./WorkbenchMessages";
import { liftLibrary as liftLibraryHelper } from "./WorkbenchLibraryDrag";
import { createNoticeSenders } from "./WorkbenchNotices";
import type { ConfirmFn, DrawerLiftEvent, WorkbenchActions, WorkbenchEngineBridge } from "./WorkbenchFacadeTypes";

export type { WorkbenchActions, WorkbenchEngineBridge } from "./WorkbenchFacadeTypes";

/** Starts the workbench engine. */
export function startWorkbenchEngine(
  bridge: WorkbenchEngineBridge,
  confirm: ConfirmFn | null,
  actions: WorkbenchActions | null,
  store: WorkbenchStoreApi,
): void {
  "use strict";
  const server = createServerReader(store);
  const writers = createWorkbenchWriters(store);
  /** Implements the `$` helper in the workbench facade module. */
  const $ = (id: string): HTMLElement | null => document.getElementById(id);
  const host = window.hxWebview;
  const HX_BOOT = window.__HX_BOOT__ || { demo: false, live: false };
  /** Implements the `modeWord` helper in the workbench facade module. */
  const modeWord = (floor: string, demo: string): string => (HX_BOOT.demo ? demo : floor);
  /** Implements the `setlistOf` helper in the workbench facade module. */
  const setlistOf = (): number | null =>
    server.state && server.state.preset && Number.isInteger(server.state.preset.setlist)
      ? server.state.preset.setlist
      : null;
  /** Implements the `setlistNames` helper in the workbench facade module. */
  const setlistNames = (): string[] => {
    const setlists = server.state?.setlists as { names?: unknown } | undefined;
    return setlists && Array.isArray(setlists.names) ? (setlists.names as string[]) : [];
  };
  /** Returns the setlist name. */
  const setlistName = (index: number | null | undefined): string => workbenchSetlistName(setlistNames(), index);
  /** Implements the `number3` helper in the workbench facade module. */
  const number3 = (n: number): string => String(n).padStart(3, "0");
  const blockFacts: BlockFactsService = new BlockFactsService(server);
  const lookService: FloorLookService = new FloorLookService({
    server,
    /** Implements the `view` helper in the workbench facade module. */
    view: () => layoutService.view,
    ...writers,
    /** Implements the `dispatchTool` helper in the workbench facade module. */
    dispatchTool: (half) => layoutService.dispatchTool(half),
    blockFacts,
    /** Implements the `ask` helper in the workbench facade module. */
    ask: (name, value) => ask(name, value),
    /** Implements the `setlistOf` helper in the workbench facade module. */
    setlistOf: () => setlistOf(),
    /** Implements the `number3` helper in the workbench facade module. */
    number3: (value) => number3(value),
    /** Implements the `modeWord` helper in the workbench facade module. */
    modeWord: (floor, demo) => modeWord(floor, demo),
    /** Implements the `tabDot` helper in the workbench facade module. */
    tabDot: (floor) => tabDot(floor),
  });
  const toneService: Tone3000Service = new Tone3000Service({
    server,
    ...writers,
    /** Implements the `view` helper in the workbench facade module. */
    view: () => layoutService.view,
    demo: !!HX_BOOT.demo,
    blockFacts,
    /** Implements the `ask` helper in the workbench facade module. */
    ask: (name, value) => ask(name, value),
    /** Implements the `toolShown` helper in the workbench facade module. */
    toolShown: () => layoutService.toolShownName,
    /** Implements the `toolPopped` helper in the workbench facade module. */
    toolPopped: () => layoutService.tonePopped,
  });
  const chainService: ChainService = new ChainService({
    server,
    ...writers,
    /** Implements the `ask` helper in the workbench facade module. */
    ask: (name, value) => ask(name, value),
    blockFacts,
    tone3000: toneService,
    /** Returns the layout. */
    getLayout: () => layoutService.layout,
    /** Returns the picking. */
    getPicking: () => (inspectorService.picking || null) as ChainPicking | null,
    /** Returns the block view. */
    getBlockView: (block) => inspectorService.blockView(block),
    /** Returns the shown. */
    getShown: (param, value) => shown(param, value),
    /** Measures the board. */
    measureBoard: (sizes) => {
      const board = $("board");
      if (!board) return null;
      const style = getComputedStyle(board);
      return Math.max(
        800,
        board.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - sizes.TAG,
      );
    },
    stage: {
      /** Implements the `sizes` helper in the workbench facade module. */
      sizes: (paths) => layoutService.stageSizes(paths),
      /** Implements the `pictures` helper in the workbench facade module. */
      pictures: (block) => layoutService.stagePictures(block),
      /** Implements the `gearClass` helper in the workbench facade module. */
      gearClass: (block) => layoutService.gearClass(block),
      /** Returns the scene name. */
      sceneName: () => (server.state ? lookService.sceneName(layoutService.stageScene()) : ""),
      /** Implements the `pinned` helper in the workbench facade module. */
      pinned: () => layoutService.scenePinned(),
      /** Implements the `key` helper in the workbench facade module. */
      key: () => layoutService.stageKey(),
    },
  });
  const { ask, editAskedAt } = createWorkbenchAskTracker(bridge, chainService);
  const historyService: HistoryService = new HistoryService({
    server,
    /** Implements the `ask` helper in the workbench facade module. */
    ask: (name, value) => ask(name, value),
    /** Implements the `render` operation. */
    render: () => render(),
    /** Clears the held. */
    clearHeld: () => held.clear(),
    /** Clears the snap held. */
    clearSnapHeld: () => inspectorService.snapHeld.clear(),
    /** Handles the undo applied event. */
    onUndoApplied: () => {
      inspectorService.clearAfterUndo();
      chainService.invalidate();
    },
  });
  const inspectorService: InspectorService = new InspectorService({
    server,
    ...writers,
    /** Implements the `ask` helper in the workbench facade module. */
    ask: (name, value) => ask(name, value),
    /** Implements the `toast` helper in the workbench facade module. */
    toast: (words) => toast(words),
    blockFacts,
    chainService,
    historyService,
    /** Returns the layout. */
    getLayout: () => layoutService.layout,
    /** Returns the coming. */
    getComing: () => !!pick.localPick,
    /** Implements the `render` operation. */
    render: () => render(),
  });
  const levelsService: LevelsService = new LevelsService({
    server,
    /** Implements the `view` helper in the workbench facade module. */
    view: () => layoutService.view,
    ...writers,
    /** Implements the `ask` helper in the workbench facade module. */
    ask: (name, value) => ask(name, value),
    /** Implements the `confirm` helper in the workbench facade module. */
    confirm: (message, ok, withInput) => confirmBox(message, ok, withInput),
    /** Implements the `toast` helper in the workbench facade module. */
    toast: (words) => toast(words),
    /** Sets the view. */
    setView: (action, name) => layoutService.setView(action, name),
    /** Implements the `number3` helper in the workbench facade module. */
    number3: (value) => number3(value),
    /** Returns the setlist name. */
    setlistName: (index) => setlistName(index),
    /** Implements the `libraryRefresh` helper in the workbench facade module. */
    libraryRefresh: () => libraryService.publish(),
  });
  const libraryService: LibraryService = new LibraryService({
    server,
    ...writers,
    /** Implements the `ask` helper in the workbench facade module. */
    ask: (name, value) => ask(name, value),
    /** Implements the `toast` helper in the workbench facade module. */
    toast: (words) => toast(words),
    blockFacts,
    chainService,
    levelsService,
    /** Returns the view. */
    getView: () => layoutService.view,
    /** Implements the `demo` helper in the workbench facade module. */
    demo: () => !!HX_BOOT.demo,
    /** Implements the `dispatchViewHeader` helper in the workbench facade module. */
    dispatchViewHeader: (full, sub) => layoutService.dispatchViewHeader(full, sub),
    /** Implements the `subtitle` helper in the workbench facade module. */
    subtitle: () => layoutService.thingSub("library"),
    /** Implements the `irIcon` helper in the workbench facade module. */
    irIcon: () => layoutService.railIcon("ir"),
    /** Implements the `setlistOf` helper in the workbench facade module. */
    setlistOf: () => setlistOf(),
  });
  const presetService: PresetNavigationService = new PresetNavigationService({
    server,
    ...writers,
    /** Implements the `ask` helper in the workbench facade module. */
    ask: (name, value) => ask(name, value),
    /** Implements the `toast` helper in the workbench facade module. */
    toast: (words) => toast(words),
    /** Implements the `stickyNote` helper in the workbench facade module. */
    stickyNote: (words) => stickyNote(words),
    /** Implements the `confirm` helper in the workbench facade module. */
    confirm: (message, ok, withInput) => confirmBox(message, ok, withInput),
    blockFacts,
    historyService,
    levelsService,
    toneService,
    /** Returns the view. */
    getView: () => layoutService.view,
    /** Implements the `dispatchViewHeader` helper in the workbench facade module. */
    dispatchViewHeader: (full, sub) => layoutService.dispatchViewHeader(full, sub),
    /** Implements the `miniRows` helper in the workbench facade module. */
    miniRows: () => layoutService.miniRows(),
    /** Implements the `presetsSubtitle` helper in the workbench facade module. */
    presetsSubtitle: () => layoutService.thingSub("presets"),
    /** Synchronizes the tool. */
    syncTool: () => layoutService.syncTool(),
    /** Closes the menu. */
    closeMenu: () => layoutService.closeMenu(),
    /** Implements the `render` operation. */
    render: () => render(),
    getEditAskedAt: editAskedAt,
    /** Implements the `presetButtonLeft` helper in the workbench facade module. */
    presetButtonLeft: () => $("presetButton")?.offsetLeft ?? 0,
    /** Checks the `canExpandPresets` condition. */
    canExpandPresets: () => layoutService.canExpand("presets"),
    /** Implements the `expandIcon` helper in the workbench facade module. */
    expandIcon: () => layoutService.icon("expand"),
    /** Implements the `listenKeys` helper in the workbench facade module. */
    listenKeys: (handler) => {
      addEventListener("keydown", handler, true);
      return () => removeEventListener("keydown", handler, true);
    },
  });
  const layoutService: LayoutViewService = new LayoutViewService({
    server,
    ...writers,
    /** Implements the `ask` helper in the workbench facade module. */
    ask: (name, value) => ask(name, value),
    demo: !!HX_BOOT.demo,
    blockFacts,
    chainService,
    inspectorService,
    levelsService,
    lookService,
    toneService,
    presetService,
    libraryService,
    /** Measures the board. */
    measureBoard: () => {
      const board = $("board");
      return { clientWidth: board ? board.clientWidth : 1200, clientHeight: board ? board.clientHeight : 500 };
    },
    /** Implements the `frameRect` helper in the workbench facade module. */
    frameRect: () => {
      const body = layoutService.view.full ? $("vbody")?.querySelector(".t3web") || $("vbody") : $("toolBody");
      const rect = body ? body.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 };
      const ratio = window.devicePixelRatio || 1;
      return {
        x: Math.round(rect.left * ratio),
        y: Math.round(rect.top * ratio),
        w: Math.round(rect.width * ratio),
        h: Math.round(rect.height * ratio),
      };
    },
    /** Implements the `pixelRatio` helper in the workbench facade module. */
    pixelRatio: () => window.devicePixelRatio || 1,
  });
  const renderDeps: WorkbenchRenderDeps = {
    server,
    chainService,
    historyService,
    inspectorService,
    presetService,
    layoutService,
    lookService,
    levelsService,
    libraryService,
    toneService,
  };
  /** Implements the `render` operation. */
  const render = (): void => renderWorkbench(renderDeps);
  const { pick, pickBlock } = createBlockPicker({
    store,
    inspectorService,
    chainService,
    layoutService,
    ask,
    render,
  });
  if (actions) {
    bindWorkbenchActions({
      actions,
      server,
      host,
      store,
      /** Implements the `ask` helper in the workbench facade module. */
      ask: (name, value) => ask(name, value),
      /** Implements the `toast` helper in the workbench facade module. */
      toast: (words) => toast(words),
      pickBlock,
      /** Sets the value. */
      setValue: (block, key, value, phase) => setValue(block, key, value, phase),
      liftLibrary,
      layoutService,
      presetService,
      inspectorService,
      historyService,
      libraryService,
      levelsService,
      lookService,
      chainService,
    });
  }
  const held = new Map<string, { value: unknown; until: number }>();
  const tools = createParamTools({
    /** Returns the catalog. */
    getCatalog: () => server.catalog,
    /** Returns the state. */
    getState: () => server.state,
    /** Implements the `ask` helper in the workbench facade module. */
    ask: (name: string, value?: unknown) => ask(name, value),
    /** Implements the `slotLabel` helper in the workbench facade module. */
    slotLabel: (value: number) => blockFacts.slotLabel(value),
    held,
  });
  const { setValue } = tools;
  /** Implements the `shown` helper in the workbench facade module. */
  const shown = (param: unknown, value: unknown): string => tools.shown(param as ParamShape, value);
  const { stickyNote, toast } = createNoticeSenders({
    showToast: (text) => store.getState().showToast(text),
    setSticky: (text) => store.getState().setSticky(text),
  });

  // ---- a question before something is done --------------------------------------------------------------------------
  // (resolves true, the typed text with withInput, or false)
  function confirmBox(words: string, ok?: string, withInput?: boolean | string): Promise<unknown> {
    if (typeof confirm === "function") return confirm(words, ok, withInput);
    return Promise.resolve(false);
  }

  /** Implements the `liftLibrary` helper in the workbench facade module. */
  function liftLibrary(event: DrawerLiftEvent, which: string, kind: DrawerKind | undefined, capture: LibraryRow): void {
    liftLibraryHelper(event, which, kind, capture, {
      libraryService,
      chainService,
      setLibraryDrag: writers.setLibraryDrag,
    });
  }

  const eventDeps: WorkbenchEventDeps = {
    host,
    server,
    store,
    ask,
    presetService,
    layoutService,
    inspectorService,
    chainService,
    blockFacts,
  };
  startWorkbenchTimers(eventDeps);
  const receive = createWorkbenchReceiver({
    store,
    chainService,
    inspectorService,
    historyService,
    layoutService,
    levelsService,
    lookService,
    toneService,
    libraryService,
    presetService,
    pick,
    pickBlock,
    stickyNote,
    render,
    ask,
  });
  bridge.setReceiver((message) => {
    receive(message);
    if (message.type === "favouritesImport") ask("favourites", { what: "import", favourites: message.favourites });
    if (message.type === "fileChosen") ask("files", message.request);
    if (message.type === "backupChosen") ask("backup", message.request);
  });
  bindWorkbenchEvents(eventDeps);
  layoutService.drawRail();
  layoutService.drawDrawer();
  bindBoardResize(eventDeps);
}
