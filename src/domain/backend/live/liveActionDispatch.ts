// Routing of the live session's page requests to the block, routing, snapshot and preset action ports.

import type { ServerMessage } from "../../../shared/protocol/messages";
import {
  addBlockAction,
  modelBlockAction,
  moveBlockAction,
  removeBlockAction,
  setBlockValueAction,
} from "./liveBlockActions";
import { renameAction } from "./liveNameActions";
import { portAction } from "./livePortActions";
import { historyStep, presetAction, saveAction, setlistAction } from "./livePresetActions";
import { endpointAction, moveSplitAction, routeAction, splitTypeAction } from "./liveRoutingActions";
import { snapValueAction, snapshotAction, tempoAction } from "./liveSnapshotActions";
import { tempoDestinationAction } from "./liveTempoActions";
import { endsAction } from "./liveEndsActions";
import { defaultsAction } from "./liveDefaultActions";
import { blockClipAction } from "./liveClipActions";
import { busClipAction } from "./liveBusClipActions";
import { clearAssignmentsEdit } from "./liveAssignments";
import { favouriteAction } from "./liveFavouriteActions";
import { commandCenterAction } from "./liveCommandCenterActions";
import { geqAction } from "./liveGeqActions";
import { severalAction } from "./liveSelectionActions";
import { snapshotClipAction } from "./liveSnapshotClipActions";
import { liveParityAction } from "./liveParityDispatch";
import type { LiveHost } from "./liveTypes";

export interface LiveActionHost extends LiveHost {
  reload(): ServerMessage[];
}

/** Implements the `liveAction` helper in the live action dispatch module. */
export function liveAction(
  host: LiveActionHost,
  name: string,
  value: unknown,
): ServerMessage[] | Promise<ServerMessage[]> | undefined {
  return (
    blockGroup(host, name, value) ??
    routingGroup(host, name, value) ??
    snapshotGroup(host, name, value) ??
    presetGroup(host, name, value) ??
    portAction(host, name, value) ??
    (name === "edit"
      ? (clearAssignmentsEdit(host, value) ??
        snapshotClipAction(host, value) ??
        busClipAction(host, value) ??
        blockClipAction(host, value))
      : undefined) ??
    (name === "defaults" ? defaultsAction(host, value) : undefined) ??
    (name === "several" ? severalAction(host, value) : undefined) ??
    (name === "commandCenter" ? commandCenterAction(host, value) : undefined) ??
    (name === "geq" ? geqAction(host, value) : undefined) ??
    (name === "favourites" ? favouriteAction(host, value) : undefined) ??
    liveParityAction(host, name, value)
  );
}

/** Implements the `blockGroup` helper in the live action dispatch module. */
function blockGroup(host: LiveActionHost, name: string, value: unknown): ServerMessage[] | undefined {
  if (name === "add") return addBlockAction(host, value);
  if (name === "move") return moveBlockAction(host, value);
  if (name === "set") return setRequest(host, value);
  if (name === "model") {
    const block = host.findBlock(value);
    return block ? modelBlockAction(host, block, value) : host.notice("The block is not in the unit’s preset.");
  }
  if (name === "remove") {
    const block = host.findBlock(value);
    return block ? removeBlockAction(host, block) : host.notice("The block is not in the unit’s preset.");
  }
  return undefined;
}

/** Sets the request. */
function setRequest(host: LiveActionHost, value: unknown): ServerMessage[] {
  const block = host.findBlock(value);
  if (!block) return host.notice("The block is not in the unit’s preset.");
  const selected = host.state.selected;
  if (!selected || selected.dsp !== block.dsp || selected.id !== block.id) {
    return host.notice("Select the block before editing its parameters.");
  }
  return setBlockValueAction(host, block, value);
}

/** Implements the `routingGroup` helper in the live action dispatch module. */
function routingGroup(host: LiveActionHost, name: string, value: unknown): ServerMessage[] | undefined {
  if (name === "tempo") return tempoAction(host, value);
  if (name === "tempoDestination") return tempoDestinationAction(host, value);
  if (name === "ends") return endsAction(host, value);
  if (name === "endpoint") return endpointAction(host, value);
  if (name === "route") return routeAction(host, value);
  if (name === "splitType") return splitTypeAction(host, value);
  if (name === "moveSplit") return moveSplitAction(host, value);
  return undefined;
}

/** Implements the `snapshotGroup` helper in the live action dispatch module. */
function snapshotGroup(host: LiveActionHost, name: string, value: unknown): ServerMessage[] | undefined {
  if (name === "snapshot") return snapshotAction(host, value);
  if (name === "rename") return renameAction(host, value);
  if (name === "snapValue") {
    const block = host.findBlock(value);
    return block ? snapValueAction(host, block, value) : host.notice("The block is not in the unit’s preset.");
  }
  return undefined;
}

/** Implements the `presetGroup` helper in the live action dispatch module. */
function presetGroup(host: LiveActionHost, name: string, value: unknown): ServerMessage[] | undefined {
  if (name === "setlist") return setlistAction(host, value);
  if (name === "preset") return presetAction(host, value);
  if (name === "save") return saveAction(host, value);
  if (name === "undo" || name === "redo") return historyStep(host, name === "undo");
  if (name === "reload") {
    host.undoBlobs.length = 0;
    host.redoBlobs.length = 0;
    return host.reload();
  }
  return undefined;
}
