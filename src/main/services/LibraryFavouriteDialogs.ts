// Favourites file dialogs: export the list as the app's `.json`, export one or every favourite as
// HX Edit's `.fav` files, and import `.fav`/`.json` favourites back. Electron's dialogs pick the
// files; this module only encodes, writes, reads and validates them for the page.

import fsp from "node:fs/promises";
import path from "node:path";

import {
  decodeFavouriteFile,
  decodeFavouritesJson,
  encodeFavouriteFile,
  encodeFavouritesJson,
  favouriteFileOf,
  favouriteFromFile,
} from "../../domain/backend/floorfiles/favFile";
import type { LibraryChoice } from "../../shared/ipc/contracts";
import type { ServerMessage } from "../../shared/protocol/messages";
import type { Favourite } from "../../shared/types/floorAux";
import type { DialogAdapter } from "./LibraryDialogTypes";
import { notice } from "./libraryFiles";

/** A file name for a favourite: its safe characters only, never empty. */
function fileName(name: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return cleaned || "favourite";
}

/** The favourite records of a list the page sent, ignoring entries that are not favourites. */
function favouriteList(value: unknown): Favourite[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is Favourite =>
      !!item &&
      typeof item === "object" &&
      typeof (item as Favourite).name === "string" &&
      (item as Favourite).name.length > 0,
  );
}

/** The one favourite record a single-value export names. */
function favouriteOf(value: unknown): Favourite | null {
  return favouriteList([value])[0] ?? null;
}

/** Plural wording for a number of favourites. */
function counted(count: number): string {
  return `${count} favourite${count === 1 ? "" : "s"}`;
}

/** Writes the app's favourites `.json` export after the player picks the file. */
async function exportAll(dialog: DialogAdapter, window: unknown, value: unknown): Promise<ServerMessage[]> {
  const list = favouriteList(value);
  if (!list.length) return notice("There are no favourites to export.");
  const picked = await dialog.showSaveDialog(window, {
    title: "Export favourites",
    defaultPath: "hx-favourites.json",
    filters: [{ name: "HX Edit Unbound favourites", extensions: ["json"] }],
  });
  if (picked.canceled || !picked.filePath) return [];
  try {
    await fsp.writeFile(picked.filePath, encodeFavouritesJson(list));
  } catch {
    return notice("The favourites could not be written.");
  }
  return notice(`${counted(list.length)} exported.`);
}

/** Writes one favourite as an HX Edit `.fav` file after the player picks the file. */
async function exportOne(dialog: DialogAdapter, window: unknown, value: unknown): Promise<ServerMessage[]> {
  const favourite = favouriteOf(value);
  if (!favourite) return notice("There is no favourite to export.");
  const picked = await dialog.showSaveDialog(window, {
    title: "Export the favourite",
    defaultPath: `${fileName(favourite.name)}.fav`,
    filters: [{ name: "HX Edit favourite", extensions: ["fav"] }],
  });
  if (picked.canceled || !picked.filePath) return [];
  try {
    await fsp.writeFile(picked.filePath, encodeFavouriteFile(favouriteFileOf(favourite)));
  } catch {
    return notice("The favourite could not be written.");
  }
  return notice(`Exported to ${path.basename(picked.filePath)}`);
}

/** A path in a folder no file holds yet, adding a number to the name when one is taken. */
async function unusedPath(dir: string, base: string): Promise<string> {
  for (let count = 1; count < 1000; count += 1) {
    const target = path.join(dir, `${base}${count === 1 ? "" : ` (${count})`}.fav`);
    try {
      await fsp.access(target);
    } catch {
      return target;
    }
  }
  throw new Error("No free file name.");
}

/** Writes every favourite as its own `.fav` file into the folder the player picks. */
async function exportFolder(dialog: DialogAdapter, window: unknown, value: unknown): Promise<ServerMessage[]> {
  const list = favouriteList(value);
  if (!list.length) return notice("There are no favourites to export.");
  const picked = await dialog.showOpenDialog(window, {
    title: "Export favourites as .fav files in this folder",
    properties: ["openDirectory", "createDirectory"],
  });
  if (picked.canceled || !picked.filePaths[0]) return [];
  const dir = picked.filePaths[0];
  try {
    for (const favourite of list)
      await fsp.writeFile(
        await unusedPath(dir, fileName(favourite.name)),
        encodeFavouriteFile(favouriteFileOf(favourite)),
      );
  } catch {
    return notice("The favourites could not be written.");
  }
  return notice(`${counted(list.length)} exported to the folder ${path.basename(dir)}.`);
}

/** Decodes one chosen `.fav` or `.json` file; a string is the reason it was left out. */
async function readFavourites(file: string, start: number): Promise<Favourite[] | string> {
  try {
    const data = await fsp.readFile(file);
    if (path.extname(file).toLowerCase() === ".json") {
      return decodeFavouritesJson(data) ?? `${path.basename(file)}: not a favourites file.`;
    }
    const one = decodeFavouriteFile(data);
    return one ? [favouriteFromFile(one, start + 1)] : `${path.basename(file)}: not a favourite file.`;
  } catch {
    return `${path.basename(file)}: the file could not be read.`;
  }
}

/** Reads the chosen `.fav` and `.json` files and sends the favourites to the page to be added. */
async function importFiles(dialog: DialogAdapter, window: unknown): Promise<ServerMessage[]> {
  const picked = await dialog.showOpenDialog(window, {
    title: "Import favourites",
    properties: ["openFile", "multiSelections"],
    filters: [{ name: "Favourites (.fav, .json)", extensions: ["fav", "json"] }],
  });
  if (picked.canceled || !picked.filePaths.length) return [];
  const imported: Favourite[] = [];
  const notes: string[] = [];
  for (const file of picked.filePaths) {
    const read = await readFavourites(file, imported.length);
    if (typeof read === "string") notes.push(read);
    else imported.push(...read);
  }
  const messages: ServerMessage[] = imported.length ? [{ type: "favouritesImport", favourites: imported }] : [];
  for (const text of notes) messages.push(...notice(text));
  return messages.length ? messages : notice("No favourites were imported.");
}

/** Runs the favourites file-dialog kind the page asked for. */
export async function chooseFavouritesFile(
  dialog: DialogAdapter,
  window: unknown,
  choice: LibraryChoice,
): Promise<ServerMessage[]> {
  if (choice.kind === "exportFavourites") return exportAll(dialog, window, choice.favourites);
  if (choice.kind === "exportFavourite") return exportOne(dialog, window, choice.favourite);
  if (choice.kind === "favExport") return exportFolder(dialog, window, choice.favourites);
  if (choice.kind === "importFavourites") return importFiles(dialog, window);
  return notice("Unknown favourites file action.");
}
