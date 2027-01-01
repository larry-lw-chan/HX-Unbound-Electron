// Worker answers for the parity-aux request: the Global EQ (settings 190..203) and the favourites
// family over the session's own settings, librarian and editor channels. Other families still
// answer with the honest "not wired yet" refusal.

import type { LiveSessionService } from "../../domain/backend/live";
import type { AuxWorkerParams } from "../../domain/backend/firmware/workerAuxProtocol";
import type { FirmwareWorkerResponse } from "../../domain/backend/firmware/workerProtocol";
import { readGeqSettings, writeGeqSetting } from "../services/floor/FloorAuxProtocol";
import {
  readCommand,
  writeCommandType,
  writeCommandValue,
  type CommandChannel,
} from "../services/floor/FloorAuxCommandProtocol";
import {
  deleteFavourite,
  listFavourites,
  readFavourite,
  renameFavourite,
  saveFavourite,
  useFavourite,
  writeFavourite,
} from "../services/floor/FloorAuxFavouritesProtocol";
import { isUsbMap, type UsbMap } from "../../domain/backend/usb/types";

/** The refusal answer for an aux request the worker cannot serve. */
function refused(id: number, detail: string): FirmwareWorkerResponse {
  return { id, ok: true, result: "refused", detail };
}

/** Answers one parity-aux request with the family's Floor handler, or its refusal. */
export function auxWorkerResponse(
  id: number,
  session: LiveSessionService | null,
  params: AuxWorkerParams,
): FirmwareWorkerResponse {
  if (session === null) return { id, ok: false, error: { code: "NO_SESSION", message: "No live session is open." } };
  if (params.family === "favourite") return favouriteResponse(id, session, params);
  if (params.family === "command-center") return commandCenterResponse(id, session, params);
  if (params.family !== "geq")
    return { id, ok: true, result: "refused", detail: "This firmware operation is not wired yet." };
  const channel = session.editor.editor;
  if (!channel) return refused(id, "The Editor settings channel is unavailable.");
  if (params.action === "read") return { id, ok: true, result: "confirmed", value: readGeqSettings(channel) };
  const number = params.number ?? params.id;
  const outcome = writeGeqSetting(channel, number, params.value);
  return outcome.ok
    ? { id, ok: true, result: "confirmed", value: outcome.value }
    : { id, ok: true, result: outcome.outcome, detail: outcome.reason };
}

/** Answers the favourites family: list, use, delete, delete-several, rename and save. */
function favouriteResponse(id: number, session: LiveSessionService, params: AuxWorkerParams): FirmwareWorkerResponse {
  const librarian = session.editor.librarian;
  const editorChannel = session.editor.editor;
  if (!librarian || !editorChannel) return refused(id, "The Floor's librarian channel is unavailable.");
  if (params.action === "read") return { id, ok: true, result: "confirmed", value: listFavourites(librarian) };
  if (params.action === "copy") return copyResponse(id, librarian, params.number);
  try {
    const done = favouriteWrite(librarian, editorChannel, params);
    return done === null
      ? refused(id, "That favourite action is not wired yet.")
      : { id, ok: true, result: "confirmed" };
  } catch (error) {
    return {
      id,
      ok: false,
      error: { code: "FLOOR_ERROR", message: error instanceof Error ? error.message : String(error) },
    };
  }
}

/** Deletes every numbered favourite in the list. */
function deleteSeveral(librarian: { request(command: number, body: unknown): unknown }, numbers: unknown): true {
  const list = Array.isArray(numbers) ? numbers : [];
  for (const item of list) if (typeof item === "number") deleteFavourite(librarian, item);
  return true;
}

/** Copies one favourite's data into the answer; the page keeps it as the clipboard. */
function copyResponse(
  id: number,
  librarian: { request(command: number, body: unknown): unknown },
  number: unknown,
): FirmwareWorkerResponse {
  if (typeof number !== "number" || !Number.isInteger(number)) return refused(id, "A favourite number is needed.");
  try {
    return { id, ok: true, result: "confirmed", value: readFavourite(librarian, number) };
  } catch (error) {
    return {
      id,
      ok: false,
      error: { code: "FLOOR_ERROR", message: error instanceof Error ? error.message : String(error) },
    };
  }
}

/** Moves one favourite up or down: write the copy at the new place, then delete the old one. */
function moveFavourite(
  librarian: { request(command: number, body: unknown): unknown },
  number: number,
  by: -1 | 1,
  name: string,
): void {
  const held = readFavourite(librarian, number);
  const target = by < 0 ? number - 1 : number + 2;
  if (target < 1) throw new Error("A favourite cannot move before the first one.");
  writeFavourite(librarian, target, name, held, true);
  deleteFavourite(librarian, by < 0 ? number + 1 : number);
}

/** Runs one favourite write action; null when the action is not wired yet. */
function favouriteWrite(
  librarian: { request(command: number, body: unknown): unknown },
  editorChannel: { request(command: number, body: unknown): unknown },
  params: AuxWorkerParams,
): true | null {
  if (params.action === "delete-several") return deleteSeveral(librarian, params.numbers);
  const number = params.number;
  if (typeof number !== "number" || !Number.isInteger(number)) return null;
  if (params.action === "use") {
    useFavourite(editorChannel, Number(params.block), number);
    return true;
  }
  if (params.action === "delete") {
    deleteFavourite(librarian, number);
    return true;
  }
  if (params.action === "rename" && typeof params.name === "string") {
    renameFavourite(librarian, number, params.name);
    return true;
  }
  if (params.action === "save" && typeof params.name === "string") {
    saveFavourite(editorChannel, Number(params.block), number, params.name, params.insert === true);
    return true;
  }
  if (params.action === "move" && (params.by === -1 || params.by === 1) && typeof params.name === "string") {
    moveFavourite(librarian, number, params.by, params.name);
    return true;
  }
  if (writePasted(librarian, number, params)) return true;
  return null;
}

/** Writes a paste (at the given place) or an add (inserted before the number) from the sent favourite data. */
function writePasted(
  librarian: { request(command: number, body: unknown): unknown },
  number: number,
  params: AuxWorkerParams,
): boolean {
  if (params.action !== "paste" && params.action !== "add") return false;
  if (!isUsbMap(params.favourite) || typeof params.name !== "string") return false;
  const insert = params.action === "add" ? true : params.insert === true;
  writeFavourite(librarian, number, params.name, params.favourite as UsbMap, insert);
  return true;
}

/** The 24 Command Center positions (0..23): instants, footswitches, toe switch, EXP pedals and Variax. */
const COMMAND_SOURCES = Array.from({ length: 24 }, (_, source) => source);

/** Answers the Command Center family: the 24 sources' commands (read) and type/value sets. */
function commandCenterResponse(
  id: number,
  session: LiveSessionService,
  params: AuxWorkerParams,
): FirmwareWorkerResponse {
  const channel = session.editor.editor;
  if (!channel) return refused(id, "The Editor settings channel is unavailable.");
  try {
    if (params.action === "read")
      return {
        id,
        ok: true,
        result: "confirmed",
        value: COMMAND_SOURCES.map((source) => ({ source, ...readCommand(channel, source) })),
      };
    if (params.action === "set") return setCommand(id, channel, params);
    const clipped = commandClip(id, session, channel, params);
    return clipped ?? refused(id, "That Command Center action is not wired yet.");
  } catch (error) {
    return {
      id,
      ok: false,
      error: { code: "FLOOR_ERROR", message: error instanceof Error ? error.message : String(error) },
    };
  }
}

/** Sets one Command Center source's type or one of its values. */
function setCommand(id: number, channel: CommandChannel, params: AuxWorkerParams): FirmwareWorkerResponse {
  const source = params.source;
  if (typeof source !== "number" || !Number.isInteger(source)) return refused(id, "A Command Center source is needed.");
  if (params.field === "type" && typeof params.value === "number") {
    writeCommandType(channel, source, params.value);
    return { id, ok: true, result: "confirmed" };
  }
  if (params.field === "value" && typeof params.number === "number" && typeof params.value === "number") {
    writeCommandValue(channel, source, params.number, params.value);
    return { id, ok: true, result: "confirmed" };
  }
  return refused(id, "That Command Center field is not wired yet.");
}

interface CommandClip {
  type: number;
  values: number[];
}

const commandClips = new WeakMap<object, CommandClip | CommandClip[]>();

/** Copies, pastes, clears and bulk-copies Command Center positions against the session's clipboard. */
function commandClip(
  id: number,
  session: LiveSessionService,
  channel: CommandChannel,
  params: AuxWorkerParams,
): FirmwareWorkerResponse | null {
  if (params.action === "copy") return copyCommand(id, session, channel, params.source);
  if (params.action === "copy-all") return copyAllCommands(id, session, channel);
  if (params.action === "clear-all") return clearAllCommands(id, channel);
  if (params.action === "paste") return pasteCommandClip(id, session, channel, params.source);
  if (params.action === "paste-all") return pasteAllCommands(id, session, channel);
  return null;
}

/** The numeric values of one command read. */
function numericValues(read: { values: unknown[] }): number[] {
  return read.values.filter((value): value is number => typeof value === "number");
}

/** Copies one source's command into the session's clipboard. */
function copyCommand(
  id: number,
  session: LiveSessionService,
  channel: CommandChannel,
  source: unknown,
): FirmwareWorkerResponse {
  const at = Number(source);
  if (!COMMAND_SOURCES.includes(at)) return refused(id, "A Command Center source is needed.");
  const read = readCommand(channel, at);
  commandClips.set(session, { type: read.type, values: numericValues(read) });
  return { id, ok: true, result: "confirmed" };
}

/** Copies all 24 sources' commands into the session's clipboard. */
function copyAllCommands(id: number, session: LiveSessionService, channel: CommandChannel): FirmwareWorkerResponse {
  const reads = COMMAND_SOURCES.map((source) => readCommand(channel, source));
  commandClips.set(
    session,
    reads.map((read) => ({ type: read.type, values: numericValues(read) })),
  );
  return { id, ok: true, result: "confirmed" };
}

/** Clears all 24 Command Center positions (type 0). */
function clearAllCommands(id: number, channel: CommandChannel): FirmwareWorkerResponse {
  for (const source of COMMAND_SOURCES) writeCommandType(channel, source, 0);
  return { id, ok: true, result: "confirmed" };
}

/** Pastes the session's copied command at one source. */
function pasteCommandClip(
  id: number,
  session: LiveSessionService,
  channel: CommandChannel,
  source: unknown,
): FirmwareWorkerResponse {
  const clip = commandClips.get(session);
  const at = Number(source);
  if (!clip || Array.isArray(clip) || !COMMAND_SOURCES.includes(at)) return refused(id, "Copy a command first.");
  pasteCommand(channel, at, clip);
  return { id, ok: true, result: "confirmed" };
}

/** Pastes a copied all-commands clipboard over all 24 sources. */
function pasteAllCommands(id: number, session: LiveSessionService, channel: CommandChannel): FirmwareWorkerResponse {
  const clip = commandClips.get(session);
  if (!Array.isArray(clip)) return refused(id, "Copy all commands first.");
  clip.forEach((each, source) => pasteCommand(channel, source, each));
  return { id, ok: true, result: "confirmed" };
}

/** Writes one copied command's type and then its values at a source. */
function pasteCommand(channel: CommandChannel, source: number, clip: CommandClip): void {
  writeCommandType(channel, source, clip.type);
  clip.values.forEach((value, index) => writeCommandValue(channel, source, index + 1, value));
}
