import { describe, expect, it } from "vitest";

import {
  CMD_READ_COMMAND,
  CMD_SET_COMMAND_TYPE,
  CMD_SET_COMMAND_VALUE,
  K_COMMAND_SOURCE,
  K_COMMAND_TYPE,
  K_COMMAND_VALUES,
} from "../../src/domain/backend/usb/constants";
import { mapGet, usbMap } from "../../src/domain/backend/usb/types";
import { auxWorkerResponse } from "../../src/main/workers/FloorAuxWorker";
import {
  readCommand,
  writeCommandType,
  writeCommandValue,
} from "../../src/main/services/floor/FloorAuxCommandProtocol";

type Body = Parameters<typeof mapGet>[0];

function recorder(reply?: unknown) {
  const calls: { command: number; body: Body }[] = [];
  return {
    calls,
    request(command: number, body: unknown) {
      calls.push({ command, body: body as Body });
      return reply;
    },
  };
}

describe("Command Center wire", () => {
  it("reads a source's command type and values (0x30)", () => {
    const channel = recorder(
      usbMap([
        [K_COMMAND_TYPE, 15],
        [K_COMMAND_VALUES, [1, 2, 3]],
      ]),
    );
    expect(readCommand(channel, 7)).toEqual({ type: 15, values: [1, 2, 3] });
    expect(channel.calls[0]?.command).toBe(CMD_READ_COMMAND);
    expect(mapGet(channel.calls[0]!.body, K_COMMAND_SOURCE)).toBe(7);
  });

  it("writes a command type (0x43) and a command value (0x44)", () => {
    const typeChannel = recorder();
    writeCommandType(typeChannel, 7, 1);
    expect(typeChannel.calls[0]?.command).toBe(CMD_SET_COMMAND_TYPE);
    expect(mapGet(typeChannel.calls[0]!.body, K_COMMAND_TYPE)).toBe(1);
    const valueChannel = recorder();
    writeCommandValue(valueChannel, 7, 2, 64);
    expect(valueChannel.calls[0]?.command).toBe(CMD_SET_COMMAND_VALUE);
    expect(mapGet(valueChannel.calls[0]!.body, K_COMMAND_SOURCE)).toBe(7);
    expect(mapGet(valueChannel.calls[0]!.body, K_COMMAND_VALUES)).toBe(64);
  });

  it("refuses a non-map read answer instead of making up a command", () => {
    expect(() => readCommand(recorder("nope"), 1)).toThrow(/no readable command/);
  });
});

describe("parity-aux command-center worker answers", () => {
  it("reads all 24 sources and sets a type or a value through the editor channel", () => {
    const channel = recorder(
      usbMap([
        [K_COMMAND_TYPE, 1],
        [K_COMMAND_VALUES, [0, 2, 64]],
      ]),
    );
    const session = { editor: { editor: channel } } as never;
    const read = auxWorkerResponse(1, session, { family: "command-center", action: "read" });
    expect(read).toMatchObject({ ok: true, result: "confirmed" });
    expect((read as { value: unknown[] }).value).toHaveLength(24);
    expect(channel.calls.filter((call) => call.command === CMD_READ_COMMAND)).toHaveLength(24);
    const setType = auxWorkerResponse(2, session, {
      family: "command-center",
      action: "set",
      source: 7,
      field: "type",
      value: 2,
    });
    expect(setType).toMatchObject({ result: "confirmed" });
    expect(channel.calls.at(-1)?.command).toBe(CMD_SET_COMMAND_TYPE);
    const setValue = auxWorkerResponse(3, session, {
      family: "command-center",
      action: "set",
      source: 7,
      field: "value",
      number: 2,
      value: 64,
    });
    expect(setValue).toMatchObject({ result: "confirmed" });
    expect(channel.calls.at(-1)?.command).toBe(CMD_SET_COMMAND_VALUE);
  });

  it("refuses an unwired Command Center action and a missing channel", () => {
    const channel = recorder();
    const session = { editor: { editor: channel } } as never;
    expect(auxWorkerResponse(1, session, { family: "command-center", action: "paste" })).toMatchObject({
      result: "refused",
    });
    expect(auxWorkerResponse(2, { editor: {} } as never, { family: "command-center", action: "read" })).toMatchObject({
      result: "refused",
    });
  });
});

describe("parity-aux command-center clipboard actions", () => {
  it("copies one source and pastes it onto another: type first, then its values", () => {
    const channel = recorder(
      usbMap([
        [K_COMMAND_TYPE, 1],
        [K_COMMAND_VALUES, [0, 2, 64]],
      ]),
    );
    const session = { editor: { editor: channel } } as never;
    expect(auxWorkerResponse(1, session, { family: "command-center", action: "copy", source: 1 })).toMatchObject({
      result: "confirmed",
    });
    channel.calls.length = 0;
    expect(auxWorkerResponse(2, session, { family: "command-center", action: "paste", source: 3 })).toMatchObject({
      result: "confirmed",
    });
    expect(channel.calls.map((call) => call.command)).toEqual([
      CMD_SET_COMMAND_TYPE,
      CMD_SET_COMMAND_VALUE,
      CMD_SET_COMMAND_VALUE,
      CMD_SET_COMMAND_VALUE,
    ]);
  });

  it("copies all, pastes all and clears all 24 positions", () => {
    const channel = recorder(
      usbMap([
        [K_COMMAND_TYPE, 1],
        [K_COMMAND_VALUES, [0]],
      ]),
    );
    const session = { editor: { editor: channel } } as never;
    auxWorkerResponse(1, session, { family: "command-center", action: "copy-all" });
    channel.calls.length = 0;
    auxWorkerResponse(2, session, { family: "command-center", action: "paste-all" });
    expect(channel.calls.filter((call) => call.command === CMD_SET_COMMAND_TYPE)).toHaveLength(24);
    channel.calls.length = 0;
    auxWorkerResponse(3, session, { family: "command-center", action: "clear-all" });
    expect(channel.calls).toHaveLength(24);
    expect(channel.calls.every((call) => call.command === CMD_SET_COMMAND_TYPE)).toBe(true);
    expect(
      auxWorkerResponse(4, { editor: { editor: recorder() } } as never, { family: "command-center", action: "paste" }),
    ).toMatchObject({ result: "refused" });
  });
});
