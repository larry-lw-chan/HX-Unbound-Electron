// Block clipboard: copy or cut a chain block, paste it into an empty place, paste before or after a
// place by shifting that lane, and clear every block. Each edit is one undoable edit-buffer step.

import type { ServerMessage } from "../../../shared/protocol/messages";
import { BLOCKS_PER_LANE, emptySlot, grid, isBlock } from "../helix/helixBlob";
import { isRecord } from "../catalog/catalogRecord";
import type { WireMap } from "../helix/wireTypes";
import type { LiveHost } from "./liveTypes";

interface HeldBlock {
  entry: WireMap;
}

const clips = new WeakMap<LiveHost, HeldBlock>();

interface ChainSpot {
  dsp: number;
  lane: number;
  place: number;
}

/** Reads a ChainPosition ({dsp, lane, place}) from an action value. */
function spotOf(value: unknown): ChainSpot | null {
  if (!isRecord(value)) return null;
  const dsp = value.dsp;
  const lane = value.lane ?? value.path;
  const place = value.place ?? value.position;
  if ((dsp !== 0 && dsp !== 1) || (lane !== 0 && lane !== 1)) return null;
  if (typeof place !== "number" || !Number.isInteger(place) || place < 0 || place >= BLOCKS_PER_LANE) return null;
  return { dsp, lane, place };
}

/** The grid index of one chain position. */
function spotIndex(spot: ChainSpot): number {
  return spot.lane === 0 ? 1 + spot.place : 11 + spot.place;
}

/** The state block id of one chain position. */
function spotId(spot: ChainSpot): string {
  return `block${spot.lane * BLOCKS_PER_LANE + spot.place}`;
}

/** Copies one block's wire entry into the clipboard; false when the place is empty. */
function remember(host: LiveHost, spot: ChainSpot): boolean {
  const entry = grid(host.sections, spot.dsp)[spotIndex(spot)];
  if (!isBlock(entry)) return false;
  clips.set(host, { entry: structuredClone(entry) });
  return true;
}

/** The last occupied place of one lane, or -1 for an empty lane. */
function lastUsed(host: LiveHost, dsp: number, lane: number): number {
  let last = -1;
  const entries = grid(host.sections, dsp);
  for (let place = 0; place < BLOCKS_PER_LANE; place += 1) {
    if (isBlock(entries[spotIndex({ dsp, lane, place })])) last = place;
  }
  return last;
}

/** Copies the block at the given chain position. */
function copyBlockAction(host: LiveHost, value: unknown): ServerMessage[] {
  const spot = spotOf(isRecord(value) ? value.at : null);
  if (!spot || !remember(host, spot)) return host.notice("That place holds no block to copy.");
  return host.notice("Copied the block.");
}

/** Removes every occupied block in both DSP lanes as one undo step. */
function clearAllBlocksAction(host: LiveHost): ServerMessage[] {
  const previous = host.blob;
  for (const dsp of [0, 1]) {
    const entries = grid(host.sections, dsp);
    for (let place = 0; place < BLOCKS_PER_LANE; place += 1) {
      entries[spotIndex({ dsp, lane: 0, place })] = emptySlot();
      entries[spotIndex({ dsp, lane: 1, place })] = emptySlot();
    }
  }
  host.state.blocks = host.deviceBlocks();
  host.commitBlob(previous);
  host.refresh();
  return host.messages();
}

/** Writes a held block into the place at `spot` (or refuses when that place is taken). */
function placeHeld(host: LiveHost, spot: ChainSpot, entry: WireMap): ServerMessage[] {
  const entries = grid(host.sections, spot.dsp);
  if (isBlock(entries[spotIndex(spot)])) return host.notice("That place is taken: pick an empty place in the chain.");
  entries[spotIndex(spot)] = entry;
  host.state.blocks = host.deviceBlocks();
  host.state.selected = { dsp: spot.dsp, id: spotId(spot) };
  return host.messages();
}

/** Pastes the copied block into an empty chain place. */
function pasteInto(host: LiveHost, spot: ChainSpot): ServerMessage[] {
  const held = clips.get(host);
  if (!held) return host.notice("Copy a block first.");
  const entry = structuredClone(held.entry);
  const previous = host.blob;
  const placed = placeHeld(host, spot, entry);
  host.commitBlob(previous);
  host.refresh();
  return placed;
}

/** Shifts the lane from `insertAt` to the right by one and pastes the copied block there. */
function pasteShifted(host: LiveHost, spot: ChainSpot, insertAt: number): ServerMessage[] {
  const held = clips.get(host);
  if (!held) return host.notice("Copy a block first.");
  const last = lastUsed(host, spot.dsp, spot.lane);
  if (last + 1 >= BLOCKS_PER_LANE) return host.notice("There is no room to insert a block in that lane.");
  const previous = host.blob;
  const entries = grid(host.sections, spot.dsp);
  for (let place = last; place >= insertAt; place -= 1) {
    entries[spotIndex({ dsp: spot.dsp, lane: spot.lane, place: place + 1 })] =
      entries[spotIndex({ dsp: spot.dsp, lane: spot.lane, place })];
  }
  entries[spotIndex({ dsp: spot.dsp, lane: spot.lane, place: insertAt })] = structuredClone(held.entry);
  host.state.blocks = host.deviceBlocks();
  host.state.selected = { dsp: spot.dsp, id: spotId({ dsp: spot.dsp, lane: spot.lane, place: insertAt }) };
  host.commitBlob(previous);
  host.refresh();
  return host.messages();
}

/** Answers the block clipboard actions, or undefined for another edit action. */
export function blockClipAction(host: LiveHost, value: unknown): ServerMessage[] | undefined {
  if (!isRecord(value) || typeof value.what !== "string") return undefined;
  if (value.what === "copy") return copyBlockAction(host, value);
  if (value.what === "cut") {
    const spot = spotOf(value.at);
    if (!spot || !remember(host, spot)) return host.notice("That place holds no block to cut.");
    const previous = host.blob;
    grid(host.sections, spot.dsp)[spotIndex(spot)] = emptySlot();
    host.state.blocks = host.deviceBlocks();
    host.commitBlob(previous);
    host.refresh();
    return host.messages();
  }
  if (value.what === "clearAll") return clearAllBlocksAction(host);
  const spot = spotOf(value.at);
  if (!spot) return host.notice("That chain position is not valid.");
  if (value.what === "paste") return pasteInto(host, spot);
  if (value.what === "pasteBefore") return pasteShifted(host, spot, spot.place);
  if (value.what === "pasteAfter") return pasteShifted(host, spot, spot.place + 1);
  return undefined;
}
