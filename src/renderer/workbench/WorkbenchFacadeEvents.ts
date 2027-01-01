// The Workbench's DOM-level activity: menu actions, dismiss clicks, editing keys, polling timers and board resizing.

import type { WorkbenchApi } from "../../shared/ipc/preload-api";
import type { BlockFactsService } from "./services/BlockFactsService";
import type { ChainService } from "./services/ChainService";
import type { InspectorService } from "./services/InspectorService";
import type { LayoutViewService } from "./services/LayoutViewService";
import type { PresetNavigationService } from "./services/PresetNavigationService";
import type { ServerSnapshot } from "./services/ServerSnapshotStore";
import type { WorkbenchStoreApi } from "./store/types";
import { blockClipboardCommand } from "./services/BlockClipboardKeys";

export interface WorkbenchEventDeps {
  host: WorkbenchApi | undefined;
  server: ServerSnapshot;
  store: WorkbenchStoreApi;
  ask: (name: string, value?: unknown) => void;
  presetService: PresetNavigationService;
  layoutService: LayoutViewService;
  inspectorService: InspectorService;
  chainService: ChainService;
  blockFacts: BlockFactsService;
}

/** Starts the workbench timers. */
export function startWorkbenchTimers(deps: WorkbenchEventDeps): void {
  const { server, host, ask, presetService } = deps;
  setInterval(() => {
    if (server.visible && server.state) presetService.tick();
  }, 1000);
  setInterval(() => {
    if (server.visible && host) ask("poll");
  }, 500);
  setInterval(() => presetService.holdSave(), 250);
}

/** Binds the menu actions. */
function bindMenuActions(deps: WorkbenchEventDeps): void {
  const { host, store, ask, presetService } = deps;
  if (!host || typeof host.onMenuAction !== "function") return;
  host.onMenuAction((action) => {
    if (action === "tuner") store.getState().toggleTuner();
    else if (action === "nextPreset") {
      presetService.closePresets();
      presetService.loadPreset("next");
    } else if (action === "reloadFloor") ask("reload");
    else if (action === "checkUpdates") ask("updates");
    else if (action === "commandCenter" || action === "globalEq" || action === "favorites") {
      store.getState().setAuxPanel(action === "globalEq" ? "globalEq" : action);
      ask(action, { what: "read" });
    } else if (action === "importSetlistFile" || action === "importBundleFile" || action === "importPresetsFile") {
      ask("choose", {
        kind:
          action === "importSetlistFile"
            ? "importSetlist"
            : action === "importBundleFile"
              ? "importBundle"
              : "importPresets",
      });
    } else if (action === "exportSetlistFile" || action === "exportBundleFile" || action === "exportPresetsFile") {
      const preset = store.getState().server.state?.preset;
      const kind =
        action === "exportSetlistFile"
          ? "exportSetlist"
          : action === "exportBundleFile"
            ? "exportBundle"
            : "exportPreset";
      ask("choose", { kind, ...(preset ? { seen: { setlist: preset.setlist, number: preset.number } } : {}) });
    }
  });
}

/** Binds the pointer dismiss. */
function bindPointerDismiss(deps: WorkbenchEventDeps): void {
  const { presetService, layoutService } = deps;
  addEventListener("pointerdown", (e: PointerEvent) => {
    const target = e.target as Element | null;
    if (presetService.presetListOpen && !target?.closest("#presetList, #presetButton")) presetService.closePresets();
    if (layoutService.isMenuOpen && !target?.closest("#menu, #menuButton")) layoutService.closeMenu();
  });
}

/** Handles the block clipboard keys; the selected chain block is the copy source or the paste spot. */
function handleClipboardKey(e: KeyboardEvent, deps: WorkbenchEventDeps): boolean {
  const target = e.target as Element | null;
  if (!deps.server.visible || target?.closest("input, textarea, select")) return false;
  const command = blockClipboardCommand(e);
  if (!command) return false;
  e.preventDefault();
  if (command === "clearAll") {
    deps.ask("edit", { what: "clearAll" });
    return true;
  }
  const block = deps.blockFacts.current();
  if (!block || !deps.blockFacts.isChain(block)) return true;
  const at = { dsp: block.dsp, lane: block.path ?? 0, place: block.position ?? 0 };
  deps.ask("edit", { what: command, at });
  return true;
}

/** Handles the remove key. */
function handleRemoveKey(e: KeyboardEvent, deps: WorkbenchEventDeps): boolean {
  const { server, inspectorService, blockFacts } = deps;
  const target = e.target as Element | null;
  if (e.key !== "Delete" && e.key !== "Backspace") return false;
  if (!server.visible || target?.closest("input")) return false;
  const block = blockFacts.current();
  if (block && blockFacts.isChain(block)) {
    e.preventDefault();
    inspectorService.removeBlock(block);
  }
  return true;
}

/** Handles the rename key. */
function handleRenameKey(e: KeyboardEvent, deps: WorkbenchEventDeps): boolean {
  const target = e.target as Element | null;
  if (e.key !== "F2" || !deps.server.visible || target?.closest("input, textarea")) return false;
  e.preventDefault();
  deps.presetService.startRename("preset");
  return true;
}

// (the click rule: Enter replaces with what is lined up)
function handleEnterKey(e: KeyboardEvent, deps: WorkbenchEventDeps): boolean {
  const target = e.target as Element | null;
  if (
    e.key !== "Enter" ||
    !deps.server.visible ||
    !deps.inspectorService.hasLined() ||
    deps.presetService.isPresetRenaming() ||
    target?.closest("input, textarea, select")
  )
    return false;
  e.preventDefault();
  deps.inspectorService.replaceLined();
  return true;
}

// Ctrl+S in the pane: the Workbench's own Save (HX Edit's Save, then a pending preset name; the pane's browser keys are
// off, so nothing else takes it). HX Edit's own Ctrl+S and File > Save Preset do not rename a pending name.
function handleSaveKey(e: KeyboardEvent, deps: WorkbenchEventDeps): boolean {
  if (
    !(e.ctrlKey || e.metaKey) ||
    e.shiftKey ||
    e.altKey ||
    String(e.key).toLowerCase() !== "s" ||
    !deps.server.visible ||
    deps.presetService.isPresetRenaming() ||
    deps.presetService.isLeaving()
  )
    return false;
  e.preventDefault();
  deps.presetService.confirmSavePreset();
  return true;
}

/** Handles the escape key. */
function handleEscapeKey(e: KeyboardEvent, deps: WorkbenchEventDeps): void {
  if (e.key !== "Escape" || !deps.server.visible) return;
  const { presetService, layoutService, inspectorService } = deps;
  if (presetService.presetListOpen) {
    presetService.closePresets();
    return;
  }
  if (layoutService.isMenuOpen) {
    layoutService.closeMenu();
    return;
  }
  if (inspectorService.picking && !layoutService.view.full) {
    inspectorService.closePicker();
    return;
  }
  if (layoutService.view.full || layoutService.view.half) layoutService.setView("escape");
}

/** Binds the workbench events. */
export function bindWorkbenchEvents(deps: WorkbenchEventDeps): void {
  bindMenuActions(deps);
  bindPointerDismiss(deps);
  addEventListener("keydown", (e: KeyboardEvent) => {
    if (handleClipboardKey(e, deps)) return;
    if (handleRemoveKey(e, deps)) return;
    if (handleRenameKey(e, deps)) return;
    if (handleEnterKey(e, deps)) return;
    if (handleSaveKey(e, deps)) return;
    handleEscapeKey(e, deps);
  });
}

/** Binds the board resize. */
export function bindBoardResize(deps: WorkbenchEventDeps): void {
  const { server, chainService, layoutService } = deps;
  let resizing = 0;
  if (window.ResizeObserver) {
    let boardHeight = 0;
    new ResizeObserver((entries) => {
      const h = Math.round(entries[0]?.contentRect.height ?? 0);
      if (layoutService.layout !== "stage" || h === boardHeight) {
        boardHeight = h;
        return;
      }
      boardHeight = h;
      cancelAnimationFrame(resizing);
      resizing = requestAnimationFrame(() => {
        if (server.catalog && server.state && !layoutService.view.full) chainService.publish();
      });
    }).observe(document.getElementById("board") as HTMLElement);
  }
  addEventListener("resize", () => {
    cancelAnimationFrame(resizing);
    resizing = requestAnimationFrame(() => {
      if (server.catalog && server.state && !layoutService.view.full) chainService.publish();
      layoutService.syncTool();
    });
  });
}
