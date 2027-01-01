// Favourites definitions: a saved block's number, name and identity, the Floor's 128-entry limit,
// and the list edits — add, delete, batch delete, rename, move and sort — the live session applies.

import type { Favourite } from "../../../shared/types/floorAux";

/** The most favourites a Floor holds. */
const FAVOURITE_LIMIT = 128;

/** The three ways a favourite list may be ordered. */
const FAVOURITE_SORTS = ["device", "category", "name"] as const;
type FavouriteSort = (typeof FAVOURITE_SORTS)[number];

/** A shown favourite's number and name, as a delete or copy request names it. */
export interface FavouriteTarget {
  number: number;
  name: string;
}

/** True for a plain JSON object. */
function recordOf(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** True for one favourite record. */
function isFavourite(value: unknown): value is Favourite {
  const item = recordOf(value);
  if (!item) return false;
  if (typeof item.number !== "number" || !Number.isInteger(item.number)) return false;
  if (item.number < 1 || item.number > FAVOURITE_LIMIT) return false;
  return typeof item.name === "string" && item.name.length > 0;
}

/** The lowest free number for a new favourite, or null when all 128 are taken. */
export function nextFavouriteNumber(list: readonly Favourite[]): number | null {
  const used = new Set(list.map((item) => item.number));
  for (let number = 1; number <= FAVOURITE_LIMIT; number += 1) {
    if (!used.has(number)) return number;
  }
  return null;
}

/** The favourite a shown number and name identify, or null when it changed or is gone. */
export function findFavourite(list: readonly Favourite[], number: unknown, name: unknown): Favourite | null {
  if (typeof number !== "number" || typeof name !== "string") return null;
  return list.find((item) => item.number === number && item.name === name) ?? null;
}

/** Adds one favourite at its number; returns a refusal text, or null. */
export function addFavourite(list: Favourite[], favourite: Favourite): string | null {
  if (!isFavourite(favourite)) return "That is not a valid favourite.";
  if (list.some((item) => item.number === favourite.number)) return "That favourite number is already taken.";
  if (list.length >= FAVOURITE_LIMIT) return "The Favorites list is full (128).";
  list.push(favourite);
  return null;
}

/** Deletes the one favourite still shown as this number and name; returns a refusal text, or null. */
export function deleteFavourite(list: Favourite[], number: unknown, name: unknown): string | null {
  const found = findFavourite(list, number, name);
  if (!found) return "That favourite is no longer in the list as shown.";
  list.splice(list.indexOf(found), 1);
  return null;
}

/** Deletes every shown favourite only when all are still there; returns how many, or a refusal text. */
export function deleteFavourites(list: Favourite[], targets: readonly FavouriteTarget[]): number | string {
  if (targets.length === 0) return "No favourites were named.";
  const missing = targets.find((target) => !findFavourite(list, target.number, target.name));
  if (missing) return `The favourite “${missing.name}” is no longer in the list as shown.`;
  for (const target of targets) {
    const index = list.findIndex((item) => item.number === target.number && item.name === target.name);
    if (index >= 0) list.splice(index, 1);
  }
  return targets.length;
}

/** Renames the one shown favourite; returns a refusal text, or null. */
export function renameFavourite(list: Favourite[], number: unknown, name: unknown, next: unknown): string | null {
  const found = findFavourite(list, number, name);
  if (!found) return "That favourite is no longer in the list as shown.";
  if (typeof next !== "string" || next.length === 0) return "Give the favourite a name.";
  found.name = next;
  return null;
}

/** Moves the one shown favourite one place up (-1) or down (1); returns a refusal text, or null. */
export function moveFavourite(list: Favourite[], number: unknown, name: unknown, by: unknown): string | null {
  const found = findFavourite(list, number, name);
  if (!found) return "That favourite is no longer in the list as shown.";
  if (by !== -1 && by !== 1) return "Move a favourite by -1 or 1.";
  const at = list.indexOf(found);
  const to = at + by;
  if (to < 0 || to >= list.length) return "That favourite is already at the end of the list.";
  list.splice(at, 1);
  list.splice(to, 0, found);
  return null;
}

/** Sorts the list in place by device (number), category or name; returns a refusal text, or null. */
export function sortFavourites(list: Favourite[], by: unknown): string | null {
  if (typeof by !== "string" || !(FAVOURITE_SORTS as readonly string[]).includes(by)) {
    return "Sort favorites by device, category or name.";
  }
  const sort = by as FavouriteSort;
  if (sort === "device") list.sort((left, right) => left.number - right.number);
  if (sort === "category")
    list.sort(
      (left, right) => (left.category ?? "").localeCompare(right.category ?? "") || left.name.localeCompare(right.name),
    );
  if (sort === "name") list.sort((left, right) => left.name.localeCompare(right.name));
  return null;
}

/** A deep copy of one favourite, as the copy/paste clipboard holds it. */
export function copyFavourite(favourite: Favourite): Favourite {
  return structuredClone(favourite);
}

/** Turns a saved block's shown data into the favourite fields the list carries. */
export function favouriteFromBlock(block: Record<string, unknown>): Partial<Favourite> {
  const symbol = typeof block.symbol === "string" ? block.symbol : typeof block.model === "string" ? block.model : "";
  const category = typeof block.category === "string" ? block.category : undefined;
  const form = typeof block.form === "string" ? block.form : undefined;
  const out: Partial<Favourite> = { block };
  if (symbol) out.symbol = symbol;
  if (category) out.category = category;
  if (form) out.form = form;
  return out;
}
