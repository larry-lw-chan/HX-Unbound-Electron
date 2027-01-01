// Tracks the page's own asks: which ones count as edits to the loaded preset and when the last edit happened.

import type { ChainService } from "./services/ChainService";
import type { WorkbenchEngineBridge } from "./WorkbenchFacadeTypes";

// (the page's own changes to the loaded preset, for the unsaved mark: what HX Edit does by itself right after a load
// is not one of them; see receive)
const EDIT_ASKS = new Set([
  "set",
  "model",
  "capture",
  "add",
  "remove",
  "move",
  "moveSplit",
  "route",
  "endpoint",
  "assign",
  "snapValue",
  "splitType",
  "ir",
  "rename",
  "undo",
  "redo",
  "snapshot",
  "edit",
  "defaults",
  "several",
]);

export interface WorkbenchAskTracker {
  ask: (name: string, value?: unknown) => void;
  editAskedAt: () => number;
}

/** Creates the workbench ask tracker. */
export function createWorkbenchAskTracker(
  bridge: WorkbenchEngineBridge,
  chainService: ChainService,
): WorkbenchAskTracker {
  let editAskedAt = 0;
  /** Implements the `ask` helper in the workbench asks module. */
  const ask = (name: string, value?: unknown): void => {
    if (EDIT_ASKS.has(name)) editAskedAt = Date.now();
    if (name === "undo" || name === "redo") chainService.addFollow = null; // (an add undone before it showed: nothing to pick)
    bridge.ask(name, value);
  };
  return {
    ask,
    /** Returns the timestamp of the last edit ask. */
    editAskedAt: () => editAskedAt,
  };
}
