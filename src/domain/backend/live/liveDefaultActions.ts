// Block reset and the player's own per-model defaults: reset a block to the model's default values,
// save the selected block's values for its model, use those saved values on a block, forget them, or
// list them. Each applied edit is one undoable edit-buffer step.

import type { ServerMessage } from "../../../shared/protocol/messages";
import { isRecord } from "../catalog/catalogRecord";
import { blockModel } from "../helix/helixBlob";
import { entryOf } from "./liveBlobRead";
import { applyValueKey } from "./liveBlockActions";
import { newModelValues, parametersOf, symbolOf } from "./liveModels";
import { LiveError, type LiveDefaultsKey, type LiveDefaultsPort, type LiveHost } from "./liveTypes";
import type { ParamValue } from "../session/types";
import type { SessionBlock } from "../session/types";
import type { WireMap } from "../helix/wireTypes";

/** Reads a defaults key from a request value, or null when it does not name a model. */
function asKey(value: unknown): LiveDefaultsKey | null {
  if (!isRecord(value) || typeof value.primaryModel !== "string" || value.primaryModel === "") return null;
  const key: LiveDefaultsKey = { primaryModel: value.primaryModel };
  if (typeof value.composite === "boolean") key.composite = value.composite;
  if (typeof value.fxType === "number") key.fxType = value.fxType;
  return key;
}

/** Keeps only the scalar parameter values a defaults record may carry. */
function scalarValues(values: Record<string, ParamValue>): Record<string, number | string | boolean> {
  const out: Record<string, number | string | boolean> = {};
  for (const [key, value] of Object.entries(values)) {
    if (typeof value === "number" || typeof value === "string" || typeof value === "boolean") out[key] = value;
  }
  return out;
}

/** The defaults key of a block: its model symbol identifies the model defaults. */
function defaultsKeyOf(block: SessionBlock): LiveDefaultsKey {
  return { primaryModel: block.model };
}

/** Finds the block an action names, accepting a block reference or a chain position. */
function blockFor(host: LiveHost, value: unknown): SessionBlock | null {
  if (!isRecord(value)) return null;
  const at = isRecord(value.at) ? value.at : value;
  const found = host.findBlock(at, false);
  return found ?? host.findBlock({ dsp: at.dsp, id: `block${at.place}` }, false);
}

/** Applies one saved parameter value, ignoring a value this model no longer accepts. */
function applyOne(host: LiveHost, block: SessionBlock, entry: WireMap, key: string, value: unknown): void {
  try {
    applyValueKey(host, block, entry as Map<unknown, unknown>, key, value);
  } catch (error) {
    if (!(error instanceof LiveError)) throw error;
  }
}

/** Writes the given parameter values into a block as one undo step; a rejected value is skipped. */
function applyValues(host: LiveHost, block: SessionBlock, entry: WireMap, values: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(values)) applyOne(host, block, entry, key, value);
}

/** Resets a block's parameters to the model's default values. */
function resetBlockAction(host: LiveHost, block: SessionBlock): ServerMessage[] {
  const entry = entryOf(host.sections, block);
  if (!(entry instanceof Map)) return host.notice("That block is not in the unit’s preset.");
  const modelId = blockModel(entry);
  const values = newModelValues(host.models, modelId, symbolOf(host.models, modelId));
  if (!values) return host.notice("This block has no model defaults to reset to.");
  const names = parametersOf(host.models, modelId);
  const defaults: Record<string, unknown> = {};
  names.forEach((name, index) => (defaults[name] = values[index]));
  const previous = host.blob;
  applyValues(host, block, entry, defaults);
  host.commitBlob(previous);
  host.refresh();
  return host.messages();
}

/** The defaults port of the host, when the session has one. */
function defaultsOf(host: LiveHost): LiveDefaultsPort | null {
  return host.ports.defaults ?? null;
}

/** Saves the selected block's current values as that model's user defaults. */
function saveDefaultAction(host: LiveHost): ServerMessage[] {
  const block = host.state.selected ? host.findBlock(host.state.selected, false) : null;
  if (!block) return host.notice("Select a block before saving its model default.");
  const port = defaultsOf(host);
  if (!port) return host.notice("Saving model defaults is not available in this session.");
  void port.save(defaultsKeyOf(block), scalarValues(block.values ?? {}));
  return host.notice(`Saved the defaults for ${block.model}.`);
}

/** Applies the player's saved defaults for a block's model to that block. */
function useDefaultAction(host: LiveHost, value: unknown): ServerMessage[] {
  const block = blockFor(host, value);
  if (!block) return host.notice("That block is not in the unit’s preset.");
  const port = defaultsOf(host);
  if (!port) return host.notice("Using model defaults is not available in this session.");
  const saved = port.get(asKey(isRecord(value) ? value.modelKey : null) ?? defaultsKeyOf(block));
  if (!saved) return host.notice("There are no saved defaults for this model.");
  const entry = entryOf(host.sections, block);
  if (!(entry instanceof Map)) return host.notice("That block is not in the unit’s preset.");
  const previous = host.blob;
  applyValues(host, block, entry, saved);
  host.commitBlob(previous);
  host.refresh();
  return host.messages();
}

/** Forgets the player's saved defaults for a model. */
function forgetDefaultAction(host: LiveHost, key: LiveDefaultsKey): ServerMessage[] {
  const port = defaultsOf(host);
  if (!port) return host.notice("Forgetting model defaults is not available in this session.");
  void port.forget(key);
  return host.notice("Forgot the saved defaults for that model.");
}

/** Lists the player's saved model defaults. */
function listDefaultsAction(host: LiveHost): ServerMessage[] {
  const port = defaultsOf(host);
  if (!port) return host.notice("Model defaults are not available in this session.");
  const names = port.list().map((entry) => entry.key.primaryModel);
  return host.notice(
    names.length ? `Saved model defaults: ${names.join(", ")}.` : "There are no saved model defaults.",
  );
}

/** Answers the `defaults` action family. */
export function defaultsAction(host: LiveHost, value: unknown): ServerMessage[] | undefined {
  if (!isRecord(value) || typeof value.what !== "string") return undefined;
  if (value.what === "reset") {
    const block = blockFor(host, value);
    return block ? resetBlockAction(host, block) : host.notice("That block is not in the unit’s preset.");
  }
  if (value.what === "save") return saveDefaultAction(host);
  if (value.what === "use") return useDefaultAction(host, value);
  if (value.what === "forget") {
    const key = asKey(value.modelKey);
    return key ? forgetDefaultAction(host, key) : host.notice("That model has no saved defaults.");
  }
  if (value.what === "list") return listDefaultsAction(host);
  return undefined;
}
