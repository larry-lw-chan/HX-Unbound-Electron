// The live session's Command Center actions over the 24 assignment positions: read, edit one
// position's type/value/label/colour, copy and paste one, copy-all/paste-all/clear-all as one undo
// step, and undo, redo or save their state.

import type { CommandCenterPosition, CommandCenterView } from "../../../shared/types/floorAux";
import type { ServerMessage } from "../../../shared/protocol/messages";
import { isRecord } from "../catalog/catalogRecord";
import {
  clearAllPositions,
  commandCenterPosition,
  copyAllPositions,
  editCommandCenterPosition,
  emptyCommandCenter,
  isCommandCenterState,
  isReadOnlyPosition,
  longestLabel,
  pasteAllPositions,
  type CommandCenterState,
} from "../flooraux/commandCenter";
import type { LiveHost } from "./liveTypes";

interface CommandCenterHistory {
  undo: string[];
  redo: string[];
  clipOne: string | null;
  clipAll: string | null;
}

const histories = new WeakMap<LiveHost, CommandCenterHistory>();

/** The Command Center history of a host, created once. */
function historyOf(host: LiveHost): CommandCenterHistory {
  let found = histories.get(host);
  if (!found) {
    found = { undo: [], redo: [], clipOne: null, clipAll: null };
    histories.set(host, found);
  }
  return found;
}

/** The Command Center state of a host, initialised to the 24 empty positions on first use. */
function stateOf(host: LiveHost): CommandCenterState {
  if (isCommandCenterState(host.state.commandCenter)) return host.state.commandCenter;
  const fresh = emptyCommandCenter();
  host.state.commandCenter = fresh;
  return fresh;
}

/** The view the renderer shows: every position, with its computed read-only flag. */
function viewOf(host: LiveHost, state: CommandCenterState): CommandCenterView {
  return {
    connected: true,
    preset: host.state.preset.name ?? "",
    sources: state.positions.map((position) => ({ ...position, readOnly: isReadOnlyPosition(position) })),
    types: state.types,
    colors: state.colors,
    labelLongest: longestLabel(state),
    copiedAll: state.copiedAll,
  };
}

/** Sends the current Command Center view. */
function reply(host: LiveHost, state: CommandCenterState): ServerMessage[] {
  return [{ type: "commandCenter", commandCenter: viewOf(host, state) }];
}

/** Records one undo snapshot and drops the redo branch. */
function pushUndo(history: CommandCenterHistory, before: string): void {
  history.undo.push(before);
  if (history.undo.length > 40) history.undo.shift();
  history.redo.length = 0;
}

/** The JSON snapshot of a position list. */
function snapshotOf(state: CommandCenterState): string {
  return JSON.stringify(state.positions);
}

/** Restores a position list snapshot. */
function restore(state: CommandCenterState, snapshot: string): void {
  state.positions = JSON.parse(snapshot) as CommandCenterPosition[];
}

/** Applies one state mutation as one undo step, or returns the refusal notice. */
function mutate(host: LiveHost, state: CommandCenterState, change: () => string | null | void): ServerMessage[] {
  const history = historyOf(host);
  const before = snapshotOf(state);
  const failure = change();
  if (failure) return host.notice(failure);
  if (snapshotOf(state) !== before) pushUndo(history, before);
  return reply(host, state);
}

/** Edits one field of one position. */
function editAction(host: LiveHost, state: CommandCenterState, value: Record<string, unknown>): ServerMessage[] {
  return mutate(host, state, () => editCommandCenterPosition(state, value.source, value.what, value.value));
}

/** Copies one position's editable fields into the session clipboard. */
function copyAction(host: LiveHost, state: CommandCenterState, value: Record<string, unknown>): ServerMessage[] {
  const position = commandCenterPosition(state, value.source);
  if (!position) return host.notice("That Command Center position is not in the preset.");
  historyOf(host).clipOne = JSON.stringify(position);
  return reply(host, state);
}

/** Pastes the one-position clipboard onto a position. */
function pasteAction(host: LiveHost, state: CommandCenterState, value: Record<string, unknown>): ServerMessage[] {
  const clip = historyOf(host).clipOne;
  if (!clip) return host.notice("Copy a Command Center position first.");
  const copied = JSON.parse(clip) as CommandCenterPosition;
  return mutate(host, state, () => {
    const target = commandCenterPosition(state, value.source);
    if (!target) return "That Command Center position is not in the preset.";
    Object.assign(target, {
      type: copied.type,
      ...(copied.value !== undefined ? { value: copied.value } : {}),
      ...(copied.label !== undefined ? { label: copied.label } : {}),
      ...(copied.colour !== undefined ? { colour: copied.colour } : {}),
      ...(copied.values !== undefined ? { values: copied.values } : {}),
    });
    return null;
  });
}

/** Copies the whole Command Center position set into the session clipboard. */
function copyAllAction(host: LiveHost, state: CommandCenterState): ServerMessage[] {
  historyOf(host).clipAll = JSON.stringify(copyAllPositions(state));
  state.copiedAll = true;
  return reply(host, state);
}

/** Pastes the whole-set clipboard over every position, as one undo step. */
function pasteAllAction(host: LiveHost, state: CommandCenterState): ServerMessage[] {
  const clip = historyOf(host).clipAll;
  if (!clip) return host.notice("Copy all the Command Center positions first.");
  const copied = JSON.parse(clip) as CommandCenterPosition[];
  return mutate(host, state, () => pasteAllPositions(state, copied));
}

/** Clears every position back to empty, as one undo step. */
function clearAllAction(host: LiveHost, state: CommandCenterState): ServerMessage[] {
  return mutate(host, state, () => clearAllPositions(state));
}

/** Steps through the Command Center history (undo when true, redo otherwise). */
function historyAction(host: LiveHost, state: CommandCenterState, undo: boolean): ServerMessage[] {
  const history = historyOf(host);
  const from = undo ? history.undo : history.redo;
  const to = undo ? history.redo : history.undo;
  const snapshot = from.pop();
  if (snapshot === undefined) return host.notice(undo ? "There is nothing to undo." : "There is nothing to redo.");
  to.push(snapshotOf(state));
  restore(state, snapshot);
  return reply(host, state);
}

/** Marks the Command Center state saved: the undo and redo history is dropped until the next edit. */
function saveAction(host: LiveHost, state: CommandCenterState): ServerMessage[] {
  const history = historyOf(host);
  history.undo.length = 0;
  history.redo.length = 0;
  return reply(host, state);
}

/** Answers one Command Center action, or undefined for another family. */
export function commandCenterAction(host: LiveHost, value: unknown): ServerMessage[] | undefined {
  if (!isRecord(value) || typeof value.what !== "string") return undefined;
  const state = stateOf(host);
  const action = value.what;
  if (action === "read") return reply(host, state);
  if (action === "type" || action === "value" || action === "label" || action === "colour")
    return editAction(host, state, value);
  if (action === "copy") return copyAction(host, state, value);
  if (action === "paste") return pasteAction(host, state, value);
  if (action === "copyAll") return copyAllAction(host, state);
  if (action === "pasteAll") return pasteAllAction(host, state);
  if (action === "clearAll") return clearAllAction(host, state);
  if (action === "undo") return historyAction(host, state, true);
  if (action === "redo") return historyAction(host, state, false);
  if (action === "save") return saveAction(host, state);
  return host.notice("Unknown Command Center action.");
}
