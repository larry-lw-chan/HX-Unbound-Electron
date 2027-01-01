// The live session's Global EQ actions: read, bypass, mid gain and band edits, and undo/redo/save.
// Every applied change is one undo step on the session's Global EQ history; save drops that history.

import type { GlobalEqState } from "../../../shared/types/floorAux";
import type { ServerMessage } from "../../../shared/protocol/messages";
import { isRecord } from "../catalog/catalogRecord";
import { emptyGlobalEq, isGlobalEqState, setGlobalEqBand, setGlobalEqMidGain, setGlobalEqOn } from "../flooraux/geq";
import type { LiveHost } from "./liveTypes";

interface GeqHistory {
  undo: string[];
  redo: string[];
}

const histories = new WeakMap<LiveHost, GeqHistory>();

/** The Global EQ history of a host, created once. */
function historyOf(host: LiveHost): GeqHistory {
  let found = histories.get(host);
  if (!found) {
    found = { undo: [], redo: [] };
    histories.set(host, found);
  }
  return found;
}

/** The Global EQ state of a host, created empty on first use. */
function stateOf(host: LiveHost): GlobalEqState {
  if (isGlobalEqState(host.state.globalEq)) return host.state.globalEq;
  const fresh = emptyGlobalEq();
  host.state.globalEq = fresh;
  return fresh;
}

/** A copy of the state the renderer can read without sharing its band array. */
function copyOf(state: GlobalEqState): GlobalEqState {
  return { ...state, values: [...state.values] };
}

/** Sends the current Global EQ state. */
function reply(state: GlobalEqState): ServerMessage[] {
  return [{ type: "geq", geq: copyOf(state) }];
}

/** Records one undo snapshot and drops the redo branch. */
function pushUndo(history: GeqHistory, before: string): void {
  history.undo.push(before);
  if (history.undo.length > 40) history.undo.shift();
  history.redo.length = 0;
}

/** Applies one state change as one undo step, or returns the refusal notice. */
function mutate(host: LiveHost, state: GlobalEqState, change: () => string | null): ServerMessage[] {
  const history = historyOf(host);
  const before = JSON.stringify(state);
  const failure = change();
  if (failure) return host.notice(failure);
  if (JSON.stringify(state) !== before) pushUndo(history, before);
  return reply(state);
}

/** Steps through the Global EQ history (undo when true, redo otherwise). */
function historyAction(host: LiveHost, state: GlobalEqState, undo: boolean): ServerMessage[] {
  const history = historyOf(host);
  const from = undo ? history.undo : history.redo;
  const to = undo ? history.redo : history.undo;
  const snapshot = from.pop();
  if (snapshot === undefined) return host.notice(undo ? "There is nothing to undo." : "There is nothing to redo.");
  to.push(JSON.stringify(state));
  const restored = JSON.parse(snapshot) as GlobalEqState;
  state.on = restored.on;
  state.midGain = restored.midGain;
  state.midGainMost = restored.midGainMost;
  state.values = [...restored.values];
  return reply(state);
}

/** Marks the Global EQ state saved: the undo and redo history is dropped until the next edit. */
function saveAction(host: LiveHost, state: GlobalEqState): ServerMessage[] {
  const history = historyOf(host);
  history.undo.length = 0;
  history.redo.length = 0;
  return reply(state);
}

/** Answers one Global EQ action, or undefined for another family. */
export function geqAction(host: LiveHost, value: unknown): ServerMessage[] | undefined {
  if (!isRecord(value) || typeof value.what !== "string") return undefined;
  const state = stateOf(host);
  const action = value.what;
  if (action === "read") return reply(state);
  if (action === "on") return mutate(host, state, () => setGlobalEqOn(state, value.value));
  if (action === "midGain") return mutate(host, state, () => setGlobalEqMidGain(state, value.value));
  if (action === "value") return mutate(host, state, () => setGlobalEqBand(state, value.band, value.value));
  if (action === "undo") return historyAction(host, state, true);
  if (action === "redo") return historyAction(host, state, false);
  if (action === "save") return saveAction(host, state);
  return host.notice("Unknown Global EQ action.");
}
