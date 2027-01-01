// Favourite file codecs: HX Edit's plain-JSON `.fav` export (a name at data.meta.name and the block,
// with an amp's cab as slot1, under data.favorite) and the app's favourites `.json` export. Both are
// plain UTF-8 JSON; a file that does not hold what it claims is refused instead of half-read.

import type { Favourite } from "../../../shared/types/floorAux";

/** One decoded `.fav` file: the shown name and its block slots (slot0, an amp's cab as slot1). */
export interface FavouriteFile {
  name: string;
  slots: Record<string, unknown>[];
}

/** A plain JSON object, or null for anything else. */
function recordOf(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Parses JSON bytes or text; null when it is not readable JSON. */
function parseJson(bytes: Uint8Array | string): unknown {
  try {
    const text = typeof bytes === "string" ? bytes : new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/** Encodes a JSON value as UTF-8 bytes. */
function jsonBytes(value: unknown): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(value));
}

/** The block's slots in order, or null when a slot is missing its model or the numbering has a gap. */
function slotsOf(favorite: Record<string, unknown>): Record<string, unknown>[] | null {
  const numbered: [number, Record<string, unknown>][] = [];
  for (const [key, value] of Object.entries(favorite)) {
    if (!key.startsWith("slot")) return null;
    const number = Number(key.slice(4));
    const slot = recordOf(value);
    if (!Number.isInteger(number) || !slot) return null;
    if (typeof slot["@model"] !== "string" || slot["@model"].length === 0) return null;
    numbered.push([number, slot]);
  }
  numbered.sort((left, right) => left[0] - right[0]);
  if (numbered.length === 0) return null;
  return numbered.every(([number], index) => number === index) ? numbered.map(([, slot]) => slot) : null;
}

/** Decodes one `.fav` favourite file; null when it is not a readable favourite. */
export function decodeFavouriteFile(bytes: Uint8Array | string): FavouriteFile | null {
  const file = recordOf(parseJson(bytes));
  const data = recordOf(file?.data);
  const name = recordOf(data?.meta)?.name;
  if (typeof name !== "string" || name.length === 0) return null;
  const favorite = recordOf(data?.favorite);
  if (!favorite) return null;
  const slots = slotsOf(favorite);
  return slots ? { name, slots } : null;
}

/** Encodes one favourite as a `.fav` file, numbering its slots slot0, slot1, ... in order. */
export function encodeFavouriteFile(file: FavouriteFile): Uint8Array {
  const favorite: Record<string, unknown> = {};
  file.slots.forEach((slot, index) => {
    favorite[`slot${index}`] = slot;
  });
  return jsonBytes({ data: { meta: { name: file.name }, favorite } });
}

/** Builds the `.fav` slot for a favourite's shown block: an HX Edit block node with `@model`. */
function blockSlot(block: Record<string, unknown>, symbol?: string): Record<string, unknown> {
  if (typeof block["@model"] === "string" && block["@model"].length > 0) return block;
  const model = symbol ?? (typeof block.symbol === "string" ? block.symbol : "");
  const values = recordOf(block.values) ?? {};
  return {
    ...values,
    "@model": model,
    ...(typeof block["@enabled"] === "boolean" ? { "@enabled": block["@enabled"] } : {}),
  };
}

/** The `.fav` file an app favourite exports as: its name and its block (cab slot when it has one). */
export function favouriteFileOf(favourite: {
  name: string;
  symbol?: string;
  block?: Record<string, unknown>;
}): FavouriteFile {
  const block = recordOf(favourite.block) ?? {};
  const slots = [blockSlot(block, favourite.symbol)];
  const cab = recordOf(favourite.block?.cab);
  if (cab) slots.push(blockSlot(cab));
  return { name: favourite.name, slots };
}

/** Builds an app favourite from a decoded `.fav` file: its name and first slot as the block. */
export function favouriteFromFile(file: FavouriteFile, number: number): Favourite {
  const slot = file.slots[0] ?? {};
  const symbol = typeof slot["@model"] === "string" ? slot["@model"] : "";
  const favourite: Favourite = { number, name: file.name, block: slot, origin: "fav" };
  if (symbol) favourite.symbol = symbol;
  return favourite;
}

/** Names of `.fav` files whose block model the catalog does not offer, so they cannot be made. */
export function unmakeableFavourites(
  files: readonly FavouriteFile[],
  hasSymbol: (symbol: string) => boolean,
): string[] {
  return files
    .filter((file) => {
      const model = file.slots[0]?.["@model"];
      return typeof model !== "string" || !hasSymbol(model);
    })
    .map((file) => file.name);
}

/** Encodes the app's favourites `.json` export: a versioned document holding the favourite records. */
export function encodeFavouritesJson(favourites: readonly Favourite[]): Uint8Array {
  return jsonBytes({ format: "hxu-favourites", version: 1, favourites });
}

/** Decodes a favourites `.json` document; null when its format, version or entries are not readable. */
export function decodeFavouritesJson(bytes: Uint8Array | string): Favourite[] | null {
  const document = recordOf(parseJson(bytes));
  if (!document || document.format !== "hxu-favourites" || document.version !== 1) return null;
  if (!Array.isArray(document.favourites)) return null;
  const favourites: Favourite[] = [];
  for (const raw of document.favourites) {
    const item = recordOf(raw);
    if (!item || typeof item.number !== "number" || typeof item.name !== "string" || item.name.length === 0)
      return null;
    favourites.push(item as unknown as Favourite);
  }
  return favourites;
}
