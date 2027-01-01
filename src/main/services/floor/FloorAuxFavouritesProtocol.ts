// Favourites over the Floor's librarian (0x70..0x75) and editor (0x76, 0x77) commands, as the
// reference editor sends them (specs/001-standalone-feature-parity/wire-details.md, hxhost/client.py).

import {
  CMD_LIB_FAVOURITE_DELETE,
  CMD_LIB_FAVOURITE_READ,
  CMD_LIB_FAVOURITE_RENAME,
  CMD_LIB_FAVOURITE_WRITE,
  CMD_LIB_FAVOURITES,
  CMD_SAVE_FAVOURITE,
  CMD_USE_FAVOURITE,
  K_BLOCK,
  K_FAVOURITE_DATA,
  K_INSERT,
  K_NAME,
  K_SETTING_ID,
} from "../../../domain/backend/usb/constants";
import { asciiField, decodeName } from "../../../domain/backend/usb/names";
import { isUsbMap, mapGet, usbMap, type UsbMap } from "../../../domain/backend/usb/types";

/** The librarian or editor request function the favourites operations send through. */
export interface FavouriteChannel {
  request(command: number, body: unknown): unknown;
}

export interface FavouriteListEntry {
  number: number;
  name: string;
}

/** The favourite list (librarian 0x70): one entry per number with its name. */
export function listFavourites(channel: FavouriteChannel): FavouriteListEntry[] {
  const reply = channel.request(CMD_LIB_FAVOURITES, usbMap([]));
  if (!Array.isArray(reply)) return [];
  const entries: FavouriteListEntry[] = [];
  for (const entry of reply) {
    if (!isUsbMap(entry)) continue;
    const number = mapGet(entry, K_SETTING_ID);
    if (typeof number !== "number") continue;
    entries.push({ number, name: decodeName(mapGet(entry, K_NAME)) });
  }
  return entries.sort((a, b) => a.number - b.number);
}

/** All of a favourite including its values (librarian 0x71, within a job). */
export function readFavourite(channel: FavouriteChannel, number: number): UsbMap {
  const reply = channel.request(CMD_LIB_FAVOURITE_READ, usbMap([[K_SETTING_ID, number]]));
  if (!isUsbMap(reply)) throw new Error("The Floor returned no readable favourite.");
  return reply;
}

/** Writes a favourite before its number (insert true) or in its place (librarian 0x72, STORAGE). */
export function writeFavourite(
  channel: FavouriteChannel,
  number: number,
  name: string,
  data: UsbMap,
  insert: boolean,
): void {
  channel.request(
    CMD_LIB_FAVOURITE_WRITE,
    usbMap([
      [K_SETTING_ID, number],
      [K_FAVOURITE_DATA, data],
      [K_INSERT, insert],
      [K_NAME, asciiField(name)],
    ]),
  );
}

/** Deletes one favourite; the ones after it move up (librarian 0x74, STORAGE). */
export function deleteFavourite(channel: FavouriteChannel, number: number): void {
  channel.request(CMD_LIB_FAVOURITE_DELETE, usbMap([[K_SETTING_ID, number]]));
}

/** Renames one favourite (librarian 0x75, STORAGE). */
export function renameFavourite(channel: FavouriteChannel, number: number, name: string): void {
  channel.request(
    CMD_LIB_FAVOURITE_RENAME,
    usbMap([
      [K_SETTING_ID, number],
      [K_NAME, asciiField(name)],
    ]),
  );
}

/** Uses a favourite on a block (editor 0x76, edit buffer only). */
export function useFavourite(editor: FavouriteChannel, block: number, number: number): void {
  editor.request(
    CMD_USE_FAVOURITE,
    usbMap([
      [K_BLOCK, block],
      [K_SETTING_ID, number],
    ]),
  );
}

/** Saves the edit buffer's block as a favourite (editor 0x77, STORAGE). */
export function saveFavourite(
  editor: FavouriteChannel,
  block: number,
  number: number,
  name: string,
  insert: boolean,
): void {
  editor.request(
    CMD_SAVE_FAVOURITE,
    usbMap([
      [K_BLOCK, block],
      [K_SETTING_ID, number],
      [K_INSERT, insert],
      [K_NAME, asciiField(name)],
    ]),
  );
}
