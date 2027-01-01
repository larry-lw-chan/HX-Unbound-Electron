// Command Center wire: the Floor's command read (0x30) and type/value writes (0x43, 0x44), keyed by
// the command source (the position 0..23) — from the reference protocol (wire-details.md).

import {
  CMD_READ_COMMAND,
  CMD_SET_COMMAND_TYPE,
  CMD_SET_COMMAND_VALUE,
  K_COMMAND_SOURCE,
  K_COMMAND_TYPE,
  K_COMMAND_VALUES,
} from "../../../domain/backend/usb/constants";
import { isUsbMap, mapGet, usbMap } from "../../../domain/backend/usb/types";

/** The editor service channel the session owns; never a second connection. */
export interface CommandChannel {
  request(command: number, body: unknown): unknown;
}

export interface CommandRead {
  type: number;
  values: unknown[];
}

/** Reads one source's command: its type and the seven numbers the Floor answers (0x30). */
export function readCommand(channel: CommandChannel, source: number): CommandRead {
  const reply = channel.request(CMD_READ_COMMAND, usbMap([[K_COMMAND_SOURCE, source]]));
  if (!isUsbMap(reply)) throw new Error("The Floor returned no readable command.");
  const type = mapGet(reply, K_COMMAND_TYPE);
  const values = mapGet(reply, K_COMMAND_VALUES);
  return { type: typeof type === "number" ? type : 0, values: Array.isArray(values) ? values : [] };
}

/** Sets a source's command type (0x43). */
export function writeCommandType(channel: CommandChannel, source: number, type: number): void {
  channel.request(
    CMD_SET_COMMAND_TYPE,
    usbMap([
      [K_COMMAND_SOURCE, source],
      [K_COMMAND_TYPE, type],
    ]),
  );
}

/** Sets one of a source's command values (0x44), by its number from 1. */
export function writeCommandValue(channel: CommandChannel, source: number, number: number, value: number): void {
  channel.request(
    CMD_SET_COMMAND_VALUE,
    usbMap([
      [K_COMMAND_SOURCE, source],
      [K_COMMAND_TYPE, number],
      [K_COMMAND_VALUES, value],
    ]),
  );
}
