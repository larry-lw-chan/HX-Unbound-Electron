// Turns the preload host's messages into Workbench service calls and one immutable store update.

import { workbenchAddSelect, workbenchPicked } from "../../domain/workbench";
import type { ServerMessage } from "../../shared/protocol/messages";
import type { Block } from "../../shared/types/preset";
import type { Catalog } from "../../shared/types/catalog";
import type { FloorLookState } from "../../shared/types/floor";
import type { LibraryState } from "../../shared/types/library";
import type { PresetState } from "../../shared/types/preset";
import type { ToneTrayState } from "../../shared/types/tone3000";
import type { WorkbenchOptions } from "../../shared/types/app";
import type { ChainService } from "./services/ChainService";
import type { InspectorService } from "./services/InspectorService";
import type { HistoryService } from "./services/HistoryService";
import type { LayoutViewService } from "./services/LayoutViewService";
import type { LevelsService } from "./services/LevelsService";
import type { FloorLookService } from "./services/FloorLookService";
import type { Tone3000Service } from "./services/Tone3000Service";
import type { LibraryService } from "./services/LibraryService";
import type { PresetNavigationService } from "./services/PresetNavigationService";
import type { WorkbenchPickState } from "./WorkbenchFacadeTypes";
import type { WorkbenchStoreApi } from "./store/types";
import { createServerReader } from "./store/workbenchStore";
import { firmwareOperationView } from "./services/FirmwareOperationService";
import { floorSettingsView } from "./services/FloorSettingsService";
import { metronomeDirtyState } from "./services/MetronomeDirtyState";
import { presetWordOf } from "./services/PresetNavigationHelpers";
import { metronomeView } from "./services/MetronomeService";
import { namePreferenceService } from "./services/NamePreferenceService";
import { captureMigrationViewStore } from "./services/CaptureMigrationService";
import { captureVersionView } from "./services/CaptureVersionService";
import { settleDropMessages } from "./DropTransferView";
import { toneViewClosed } from "./services/TonePreviewService";

interface FacadeMessage {
  type?: string;
  kind?: string;
  data?: { text?: unknown; mode?: unknown; [key: string]: unknown } | null;
  state?: PresetState | null;
  catalog?: Catalog | null;
  dsp?: Record<string, unknown> | null;
  costs?: Record<string, number>;
  options?: WorkbenchOptions;
  text?: string;
  shown?: boolean;
  library?: LibraryState | null;
  prefs?: { levels?: unknown };
  tone?: ToneTrayState | null;
  look?: Record<string, unknown> | null;
  floor?: FloorLookState | null;
  usage?: unknown;
  previews?: unknown;
  pins?: unknown;
}

export interface WorkbenchMessageDeps {
  store: WorkbenchStoreApi;
  chainService: ChainService;
  inspectorService: InspectorService;
  historyService: HistoryService;
  layoutService: LayoutViewService;
  levelsService: LevelsService;
  lookService: FloorLookService;
  toneService: Tone3000Service;
  libraryService: LibraryService;
  presetService: PresetNavigationService;
  pick: WorkbenchPickState;
  pickBlock: (block: Block, added?: boolean) => void;
  stickyNote: (words: unknown) => void;
  render: () => void;
  ask?: (name: string, value?: unknown) => void;
}

/** Resolves the local pick against the host's latest selection without mutating prior snapshots. */
function resolveLocalPick(deps: WorkbenchMessageDeps): void {
  const { pick, store } = deps;
  const server = store.getState().server;
  if (!pick.localPick || !server.state) return;
  const seen = workbenchPicked(pick.localPick, server.state.selected, server.state.blocks, Date.now());
  pick.localPick = seen.pick;
  if (!pick.localPick || !seen.selected) return;
  store.getState().applyOptimisticPick(seen.selected);
}

/** Settles a just-added block once the host's catalog shows it. */
function settleAddedBlock(deps: WorkbenchMessageDeps): void {
  const { chainService, store } = deps;
  const server = store.getState().server;
  if (!chainService.addFollow || !server.catalog || !server.catalog.nam?.[0]) return;
  const next = workbenchAddSelect(
    chainService.addFollow,
    server.state as PresetState,
    server.catalog.nam[0],
    Date.now(),
  );
  if (next.done) chainService.addFollow = null;
  if (next.select) deps.pickBlock(next.select as unknown as Block, true);
}

/** Creates the workbench receiver. */
export function createWorkbenchReceiver(deps: WorkbenchMessageDeps): (input: ServerMessage) => void {
  const {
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
    stickyNote,
    render,
    ask = () => undefined,
  } = deps;
  const server = createServerReader(store);
  return (input: ServerMessage) => {
    if (!input || typeof input !== "object") return;
    firmwareOperationView.receive(input);
    floorSettingsView.receive(input);
    metronomeView.receive(input);
    captureMigrationViewStore.receive(input);
    captureVersionView.receive(input);
    if (input.type === "floorSettingsReading") namePreferenceService.observe(input.reading);
    const message = input as unknown as FacadeMessage;
    const priorState = store.getState().server.state;
    const priorToneView = store.getState().server.toneView;
    store.getState().applyServerMessage(input);
    if (message.type === "toneView")
      toneViewClosed(ask, priorToneView?.open === true, store.getState().server.toneView?.open === true);
    if (input.type === "metronomeChange") {
      if (input.outcome.result === "confirmed" && priorState)
        metronomeDirtyState.markConfirmed(presetWordOf(priorState));
      presetService.drawBar();
      render();
      return;
    }
    if (message.type === "catalog") {
      chainService.invalidate();
    } else if (message.type === "state") {
      const before = priorState && priorState.preset ? priorState.preset.setlist + ":" + priorState.preset.number : "",
        undoBefore = priorState && priorState.undoAt;
      const nextState = store.getState().server.state;
      // (a block picked here: shown picked until HX Edit's reading has it too; the values read meanwhile are the old
      // block's and wait; workbenchPicked)
      pick.hxSelected =
        nextState && nextState.selected ? { dsp: nextState.selected.dsp, id: nextState.selected.id } : null;
      pick.hxShown = nextState
        ? { selected: nextState.selected, values: nextState.values, assign: nextState.assign }
        : null;
      resolveLocalPick(deps);
      const settled = store.getState().server.state;
      const after = settled && settled.preset ? settled.preset.setlist + ":" + settled.preset.number : "";
      if (before !== after) metronomeDirtyState.clear();
      presetService.handleState(before, after);

      // (values set in other snapshots are shown as set until HX Edit's own record agrees: forgotten on another preset
      // or an undo)
      if (!settled) return;
      if (
        before !== after ||
        (typeof undoBefore === "number" && typeof settled.undoAt === "number" && settled.undoAt < undoBefore)
      )
        inspectorService.snapHeld.clear();
      inspectorService.reconcile();
      historyService.settleUndo();
      historyService.settleStep();
      inspectorService.settleReplaced();
      settleAddedBlock(deps);
    } else if (message.type === "dsp") {
      chainService.invalidate();
    } else if (message.type === "options") {
      // (the kept layout; an answer to an earlier pick that crosses a newer one is not followed)
      layoutService.applyServerLayout(server.options.layout ?? "");
      layoutService.drawRail();
      return;
    } else if (message.type === "notice") {
      // (a change refused: shown as it is)
      chainService.addFollow = null;
      inspectorService.clearTransient();
      store.getState().showToast(server.notice);
      inspectorService.snapHeld.clear();
      render();
      return;
    } else if (message.type === "captureTransfer") {
      // Per-file drop rows settle from the typed outcome, never from an acknowledgement.
      settleDropMessages(store, [message as unknown as ServerMessage]);
      return;
    } else if (message.type === "shown") {
      // (hidden, a tool's window goes back over HX Edit's own panel: shown again, it is placed over its frame again)
      layoutService.clearToolShown();
      if (!server.visible) {
        presetService.closePresets();
        layoutService.closeMenu();
        store.getState().clearToast();
      } else {
        render();
        layoutService.syncTool();
        levelsService.sync();
      }
      return;
    } else if (message.type === "toolClosed") {
      layoutService.toolClosed();
      return;
    } else if (message.type === "library") {
      layoutService.invalidateDrawer();
      libraryService.publish();
      layoutService.drawDrawer();
      return;
    } else if (message.type === "session" && message.kind === "toneEnded") {
      layoutService.toneGone();
      chainService.invalidate();
      if (server.state && server.catalog) chainService.publish();
      return;
    } else if (message.type === "session" && message.kind === "tone") {
      layoutService.toolArrived();
      toneService.resetShown();
      toneService.refresh();
      layoutService.publishMini();
      chainService.publish();
      return;
    } else if (message.type === "session" && message.kind === "toolOpen") {
      layoutService.toolArrived();
      return;
    } else if (message.type === "session" && message.kind === "toolFailed") {
      layoutService.toolFailed(String(message.data?.text || "") || "Its window could not start.");
      return;
    } else if (message.type === "session" && message.kind === "presentation") {
      layoutService.toolPresentation(message.data?.mode as string | undefined);
      return;
    } else if (message.type === "session" && message.kind === "notice") {
      stickyNote(message.data?.text);
      return;
    } else if (message.type === "session") {
      levelsService.receiveSession(message.kind || "", message.data || {});
      return;
    } else if (message.type === "prefs") {
      levelsService.applyPrefs(message.prefs && message.prefs.levels);
      return;
    } else if (message.type === "tone") {
      if (layoutService.view.full === "tone") toneService.publish();
      return;
    } else if (message.type === "look") {
      lookService.resetShown();
    } else if (message.type === "floor") {
      return;
    } else if (message.type === "pins") {
      presetService.resetOnPins();
    } else if (message.type !== "usage" && message.type !== "previews" && message.type !== "dspCosts") return;
    render();
  };
}
