// Multi-block selection and the operations a page can run on several blocks at once: select them,
// flip their bypass, or remove them. Each operation is one undoable edit-buffer step and refuses
// before writing anything when one of the chosen blocks does not support it.

import type { ServerMessage } from "../../../shared/protocol/messages";
import { emptySlot, grid } from "../helix/helixBlob";
import { isRecord } from "../catalog/catalogRecord";
import { entryOf, gridIndexOf } from "./liveBlobRead";
import { applyValueKey } from "./liveBlockActions";
import { LiveError, type LiveHost } from "./liveTypes";
import type { SessionBlock } from "../session/types";

/** Resolves a request's block list (chain positions or block refs) to the session's blocks. */
function resolveBlocks(host: LiveHost, value: unknown): SessionBlock[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const blocks: SessionBlock[] = [];
  for (const item of value) {
    if (!isRecord(item)) return null;
    const dsp = item.dsp;
    const id = typeof item.id === "string" ? item.id : chainIdOf(item);
    const block = host.findBlock({ dsp, id }, false);
    if (!block) return null;
    if (!blocks.some((seen) => seen.dsp === block.dsp && seen.id === block.id)) blocks.push(block);
  }
  return blocks;
}

/** The session block id of a ChainPosition ({lane, place}). */
function chainIdOf(item: Record<string, unknown>): string {
  const lane = item.lane ?? item.path;
  const place = item.place ?? item.position;
  if (typeof lane !== "number" || typeof place !== "number") return "";
  if ((lane !== 0 && lane !== 1) || !Number.isInteger(place) || place < 0 || place > 7) return "";
  return `block${lane * 8 + place}`;
}

/** Stores the chosen blocks as the session's multi-selection. */
function selectBlocksAction(host: LiveHost, value: unknown): ServerMessage[] {
  const blocks = resolveBlocks(host, value);
  if (!blocks) return host.notice("One of the selected blocks is not in the unit’s preset.");
  host.state.several = blocks.map((block) => ({ dsp: block.dsp, id: block.id }));
  return host.messages();
}

/** Flips the bypass of every selected block, after refusing any block that has no bypass. */
function bypassBlocksAction(host: LiveHost, value: unknown): ServerMessage[] {
  const blocks = resolveBlocks(host, value);
  if (!blocks) return host.notice("One of the selected blocks is not in the unit’s preset.");
  if (blocks.some((block) => !host.catalog.models?.[block.model]?.bypass))
    return host.notice("A selected block has no bypass.");
  const previous = host.blob;
  for (const block of blocks) {
    const entry = entryOf(host.sections, block);
    if (!(entry instanceof Map)) return host.notice("A selected block is not in the unit’s preset.");
  }
  try {
    for (const block of blocks) {
      const entry = entryOf(host.sections, block) as Map<unknown, unknown>;
      applyValueKey(host, block, entry, "@enabled", !block.enabled);
    }
  } catch (error) {
    if (error instanceof LiveError) return host.notice(error.message);
    throw error;
  }
  host.commitBlob(previous);
  host.refresh();
  return host.messages();
}

/** Removes every selected chain block as one undo step. */
function removeBlocksAction(host: LiveHost, value: unknown): ServerMessage[] {
  const blocks = resolveBlocks(host, value);
  if (!blocks) return host.notice("One of the selected blocks is not in the unit’s preset.");
  if (blocks.some((block) => !String(block.id).startsWith("block")))
    return host.notice("Only chain blocks can be removed together.");
  const spots = blocks.map((block) => ({ block, index: gridIndexOf(block) }));
  if (spots.some((spot) => spot.index === null)) return host.notice("A selected block is not in the unit’s preset.");
  const previous = host.blob;
  for (const spot of spots) grid(host.sections, spot.block.dsp)[spot.index as number] = emptySlot();
  host.state.blocks = host.deviceBlocks();
  host.state.selected = null;
  host.state.several = [];
  host.commitBlob(previous);
  host.refresh();
  return host.messages();
}

/** Answers the `several` action family: select, bypass or remove blocks. */
export function severalAction(host: LiveHost, value: unknown): ServerMessage[] | undefined {
  if (!isRecord(value) || typeof value.what !== "string") return undefined;
  if (value.what === "select") return selectBlocksAction(host, value.blocks);
  if (value.what === "bypass") return bypassBlocksAction(host, value.blocks);
  if (value.what === "remove") return removeBlocksAction(host, value.blocks);
  return undefined;
}
