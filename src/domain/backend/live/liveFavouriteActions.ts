// The live session's Favorites actions: list, save the selected block, copy/paste, rename, move,
// sort, delete one or several, and place a favourite's block into an empty chain place.

import type { Favourite, FavouritesView } from "../../../shared/types/floorAux";
import type { ServerMessage } from "../../../shared/protocol/messages";
import { isRecord } from "../catalog/catalogRecord";
import { BLOCKS_PER_LANE, grid, isBlock } from "../helix/helixBlob";
import { entryOf } from "./liveBlobRead";
import { addBlockAction, applyValueKey } from "./liveBlockActions";
import type { SessionBlock } from "../session/types";
import { LiveError, type LiveHost } from "./liveTypes";
import {
  addFavourite,
  copyFavourite,
  deleteFavourite,
  deleteFavourites,
  favouriteFromBlock,
  findFavourite,
  moveFavourite,
  nextFavouriteNumber,
  renameFavourite,
  sortFavourites,
  type FavouriteTarget,
} from "../flooraux/favourites";

interface FavouritesState {
  list: Favourite[];
  block: Record<string, unknown> | null;
  place: { setlist: number; number: number } | null;
  by: string;
  irs: { slot: number; name: string }[];
  copied: string | null;
}

interface ChainSpot {
  dsp: number;
  lane: number;
  place: number;
}

const clips = new WeakMap<LiveHost, Favourite>();

/** The Favorites state of a host, created empty on first use. */
function stateOf(host: LiveHost): FavouritesState {
  const current = host.state.favourites;
  if (isRecord(current) && Array.isArray(current.list)) return current as unknown as FavouritesState;
  const fresh: FavouritesState = { list: [], block: null, place: null, by: "device", irs: [], copied: null };
  host.state.favourites = fresh;
  return fresh;
}

/** The view the renderer shows. */
function viewOf(state: FavouritesState): FavouritesView {
  return {
    list: state.list,
    block: state.block,
    place: state.place,
    by: state.by,
    irs: state.irs,
    copied: state.copied,
  };
}

/** Sends the current Favorites view. */
function reply(state: FavouritesState): ServerMessage[] {
  return [{ type: "favourites", favourites: viewOf(state) }];
}

/** Saves the shown block as a new favourite. */
function saveAction(host: LiveHost, state: FavouritesState, value: Record<string, unknown>): ServerMessage[] {
  const block = isRecord(value.block) ? value.block : null;
  const wanted = isRecord(value.new) ? value.new : {};
  const name = typeof wanted.name === "string" ? wanted.name.trim() : "";
  if (!block) return host.notice("Show a block before saving it as a favourite.");
  if (!name) return host.notice("Give the favourite a name.");
  const number = typeof wanted.number === "number" ? wanted.number : nextFavouriteNumber(state.list);
  if (number === null) return host.notice("The Favorites list is full (128).");
  const favourite: Favourite = { number, name, ...favouriteFromBlock(block), block, origin: "floor" };
  const failure = addFavourite(state.list, favourite);
  if (failure) return host.notice(failure);
  state.block = block;
  return [...host.notice(`Saved “${name}” as favourite ${number}.`), ...reply(state)];
}

/** Copies the one shown favourite into the session clipboard. */
function copyAction(host: LiveHost, state: FavouritesState, value: Record<string, unknown>): ServerMessage[] {
  const found = findFavourite(state.list, value.number, value.name);
  if (!found) return host.notice("That favourite is no longer in the list as shown.");
  clips.set(host, copyFavourite(found));
  state.copied = found.name;
  return reply(state);
}

/** Pastes the copied favourite as a new favourite, at the next free number or the one named. */
function pasteAction(host: LiveHost, state: FavouritesState, value: Record<string, unknown>): ServerMessage[] {
  const clip = clips.get(host);
  if (!clip) return host.notice("Copy a favourite first.");
  const number =
    typeof value.number === "number" && Number.isInteger(value.number) ? value.number : nextFavouriteNumber(state.list);
  if (number === null) return host.notice("The Favorites list is full (128).");
  const failure = addFavourite(state.list, { ...copyFavourite(clip), number });
  if (failure) return host.notice(failure);
  return reply(state);
}

/** Deletes one shown favourite, or several only when every one shown is still present. */
function deleteAction(host: LiveHost, state: FavouritesState, value: Record<string, unknown>): ServerMessage[] {
  if (Array.isArray(value.several)) {
    const targets = value.several.filter(isTarget);
    const result = deleteFavourites(state.list, targets);
    if (typeof result === "string") return host.notice(result);
    return [...host.notice(`Deleted ${result} favourite${result === 1 ? "" : "s"}.`), ...reply(state)];
  }
  const failure = deleteFavourite(state.list, value.number, value.name);
  if (failure) return host.notice(failure);
  return reply(state);
}

/** True for a shown {number, name} target record. */
function isTarget(value: unknown): value is FavouriteTarget {
  return isRecord(value) && typeof value.number === "number" && typeof value.name === "string";
}

/** Adds imported favourites, each at the next free number, up to the list's 128 limit. */
function importAction(host: LiveHost, state: FavouritesState, value: Record<string, unknown>): ServerMessage[] {
  const incoming = Array.isArray(value.favourites) ? value.favourites : [];
  let added = 0;
  let refusal = "";
  for (const raw of incoming) {
    const number = nextFavouriteNumber(state.list);
    if (number === null) {
      refusal = "The Favorites list is full (128).";
      break;
    }
    const candidate = { ...(isRecord(raw) ? raw : {}), number } as unknown as Favourite;
    const failure = addFavourite(state.list, candidate);
    if (failure) refusal = failure;
    else added += 1;
  }
  const said = added ? `${added} favourite${added === 1 ? "" : "s"} added.` : "Nothing was added.";
  return [...host.notice(refusal ? `${said} ${refusal}` : said), ...reply(state)];
}

/** Renames, moves or sorts the list, or undefined for another action. */
function listAction(
  host: LiveHost,
  state: FavouritesState,
  value: Record<string, unknown>,
): ServerMessage[] | undefined {
  const what = value.what;
  if (what === "rename") {
    const failure = renameFavourite(state.list, value.number, value.name, value.new);
    return failure ? host.notice(failure) : reply(state);
  }
  if (what === "move") {
    const failure = moveFavourite(state.list, value.number, value.name, value.by);
    return failure ? host.notice(failure) : reply(state);
  }
  if (what === "sort") {
    const failure = sortFavourites(state.list, value.by);
    if (failure) return host.notice(failure);
    state.by = String(value.by);
    return reply(state);
  }
  return undefined;
}

/** The first empty place of one DSP's main lane. */
function firstEmptyInDsp(host: LiveHost, dsp: number): ChainSpot | null {
  for (let place = 0; place < BLOCKS_PER_LANE; place += 1) {
    if (!isBlock(grid(host.sections, dsp)[placeIndex(0, place)])) return { dsp, lane: 0, place };
  }
  return null;
}

/** The chain spot a placement request names, or the first empty place in the chain. */
function spotFor(host: LiveHost, at: unknown): ChainSpot | null {
  if (isRecord(at) && typeof at.dsp === "number" && typeof at.place === "number") {
    const lane = typeof at.lane === "number" ? at.lane : 0;
    const spot = { dsp: at.dsp, lane, place: at.place };
    return validSpot(spot) ? spot : null;
  }
  return firstEmptyInDsp(host, 0) ?? firstEmptyInDsp(host, 1);
}

/** True when a spot is one of the chain's places. */
function validSpot(spot: ChainSpot): boolean {
  if (spot.dsp !== 0 && spot.dsp !== 1) return false;
  if (spot.lane !== 0 && spot.lane !== 1) return false;
  return Number.isInteger(spot.place) && spot.place >= 0 && spot.place < BLOCKS_PER_LANE;
}

/** The grid index of a lane/place spot. */
function placeIndex(lane: number, place: number): number {
  return lane === 0 ? 1 + place : 11 + place;
}

/** The state block id of a spot. */
function spotId(spot: ChainSpot): string {
  return `block${spot.lane * BLOCKS_PER_LANE + spot.place}`;
}

/** Applies one stored value, ignoring a key or value this model no longer accepts. */
function applyOneValue(host: LiveHost, block: SessionBlock, entry: Map<unknown, unknown>, key: string, value: unknown) {
  try {
    applyValueKey(host, block, entry, key, value);
  } catch (error) {
    if (!(error instanceof LiveError)) throw error;
  }
}

/** Applies the favourite's stored parameter values to the placed block, ignoring stale keys. */
function applyValues(host: LiveHost, block: SessionBlock, data: Record<string, unknown>): void {
  const values = isRecord(data.values) ? data.values : null;
  if (!values) return;
  const entry = entryOf(host.sections, block);
  if (!(entry instanceof Map)) return;
  for (const [key, value] of Object.entries(values)) applyOneValue(host, block, entry, key, value);
}

/** Places a favourite's block in an empty chain place (or the named one) as one undo step. */
function placeAction(host: LiveHost, state: FavouritesState, value: Record<string, unknown>): ServerMessage[] {
  const fav = findFavourite(state.list, value.number, value.name);
  if (!fav) return host.notice("That favourite is not in the list.");
  const block = isRecord(fav.block) ? fav.block : {};
  const symbol = fav.symbol ?? (typeof block.model === "string" ? block.model : undefined);
  if (!symbol) return host.notice("That favourite has no block model to place.");
  const spot = spotFor(host, value.at);
  if (!spot) return host.notice("There is no empty place in the chain for this favourite.");
  const previous = host.blob;
  const undoBefore = host.undoBlobs.length;
  const added = addBlockAction(host, { dsp: spot.dsp, lane: spot.lane, place: spot.place, symbol });
  const placed = host.findBlock({ dsp: spot.dsp, id: spotId(spot) });
  if (!placed) return added;
  applyValues(host, placed, block);
  host.undoBlobs.length = undoBefore;
  host.commitBlob(previous);
  host.refresh();
  return host.messages();
}

/** Answers one Favorites action, or undefined for another family. */
export function favouriteAction(host: LiveHost, value: unknown): ServerMessage[] | undefined {
  if (!isRecord(value) || typeof value.what !== "string") return undefined;
  const state = stateOf(host);
  const action = value.what;
  if (action === "read") {
    state.place = { setlist: host.state.preset.setlist, number: host.state.preset.number };
    return reply(state);
  }
  if (action === "save") return saveAction(host, state, value);
  if (action === "import") return importAction(host, state, value);
  if (action === "copy") return copyAction(host, state, value);
  if (action === "paste") return pasteAction(host, state, value);
  if (action === "delete") return deleteAction(host, state, value);
  if (action === "rename" || action === "move" || action === "sort") {
    return listAction(host, state, value) ?? host.notice("That favourite change was not understood.");
  }
  if (action === "use" || action === "add") return placeAction(host, state, value);
  return host.notice("Unknown Favorites action.");
}
