import { describe, expect, it } from "vitest";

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
} from "../../src/domain/backend/usb/constants";
import { asciiField } from "../../src/domain/backend/usb/names";
import { mapGet, usbMap } from "../../src/domain/backend/usb/types";
import { auxWorkerResponse } from "../../src/main/workers/FloorAuxWorker";
import {
  deleteFavourite,
  listFavourites,
  readFavourite,
  renameFavourite,
  saveFavourite,
  useFavourite,
  writeFavourite,
} from "../../src/main/services/floor/FloorAuxFavouritesProtocol";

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

describe("favourites wire commands", () => {
  it("lists favourites by number with their names (librarian 0x70)", () => {
    const channel = recorder([
      usbMap([
        [K_SETTING_ID, 2],
        [K_NAME, asciiField("Second")],
      ]),
      usbMap([
        [K_SETTING_ID, 1],
        [K_NAME, asciiField("First")],
      ]),
    ]);
    expect(listFavourites(channel)).toEqual([
      { number: 1, name: "First" },
      { number: 2, name: "Second" },
    ]);
    expect(channel.calls[0]?.command).toBe(CMD_LIB_FAVOURITES);
  });

  it("reads one favourite (0x71) and writes, renames and deletes by number", () => {
    const read = readFavourite(recorder(usbMap([[K_SETTING_ID, 3]])), 3);
    expect(read).toBeDefined();
    const writeChannel = recorder();
    const data = usbMap([[K_SETTING_ID, 3]]);
    writeFavourite(writeChannel, 4, "My Amp", data, true);
    expect(writeChannel.calls[0]?.command).toBe(CMD_LIB_FAVOURITE_WRITE);
    expect(mapGet(writeChannel.calls[0]!.body, K_INSERT)).toBe(true);
    expect(mapGet(writeChannel.calls[0]!.body, K_FAVOURITE_DATA)).toBe(data);
    const nameChannel = recorder();
    renameFavourite(nameChannel, 4, "Renamed");
    expect(nameChannel.calls[0]?.command).toBe(CMD_LIB_FAVOURITE_RENAME);
    const deleteChannel = recorder();
    deleteFavourite(deleteChannel, 4);
    expect(deleteChannel.calls[0]?.command).toBe(CMD_LIB_FAVOURITE_DELETE);
  });

  it("uses a favourite on a block (editor 0x76) and saves the block as a favourite (0x77)", () => {
    const useChannel = recorder();
    useFavourite(useChannel, 7, 2);
    expect(useChannel.calls[0]?.command).toBe(CMD_USE_FAVOURITE);
    expect(mapGet(useChannel.calls[0]!.body, K_BLOCK)).toBe(7);
    const saveChannel = recorder();
    saveFavourite(saveChannel, 7, 2, "New", false);
    expect(saveChannel.calls[0]?.command).toBe(CMD_SAVE_FAVOURITE);
    expect(mapGet(saveChannel.calls[0]!.body, K_BLOCK)).toBe(7);
    expect(mapGet(saveChannel.calls[0]!.body, K_INSERT)).toBe(false);
  });

  it("throws when a read answer is not a map", () => {
    expect(() => readFavourite(recorder("nope"), 1)).toThrow(/no readable favourite/);
  });
});

describe("parity-aux favourite worker answers", () => {
  it("lists, uses, deletes, renames and saves through the session's librarian and editor channels", () => {
    const librarian = recorder([
      usbMap([
        [K_SETTING_ID, 1],
        [K_NAME, asciiField("Amp")],
      ]),
    ]);
    const editorChannel = recorder();
    const session = { editor: { librarian, editor: editorChannel } } as never;
    expect(auxWorkerResponse(1, session, { family: "favourite", action: "read" })).toMatchObject({
      ok: true,
      result: "confirmed",
      value: [{ number: 1, name: "Amp" }],
    });
    expect(auxWorkerResponse(2, session, { family: "favourite", action: "use", block: 4, number: 1 })).toMatchObject({
      result: "confirmed",
    });
    expect(editorChannel.calls.map((call) => call.command)).toEqual([CMD_USE_FAVOURITE]);
    auxWorkerResponse(3, session, { family: "favourite", action: "delete-several", numbers: [1, 2] });
    expect(librarian.calls.filter((call) => call.command === CMD_LIB_FAVOURITE_DELETE)).toHaveLength(2);
    auxWorkerResponse(4, session, { family: "favourite", action: "rename", number: 1, name: "B" });
    auxWorkerResponse(5, session, {
      family: "favourite",
      action: "save",
      block: 4,
      number: 1,
      name: "B",
      insert: true,
    });
    expect(librarian.calls.at(-1)?.command).toBe(CMD_LIB_FAVOURITE_RENAME);
    expect(editorChannel.calls.at(-1)?.command).toBe(CMD_SAVE_FAVOURITE);
  });

  it("refuses unwired actions and a missing librarian channel honestly", () => {
    const channel = recorder();
    const session = { editor: { librarian: channel, editor: channel } } as never;
    expect(auxWorkerResponse(1, session, { family: "favourite", action: "sort" })).toMatchObject({ result: "refused" });
    const bare = { editor: {} } as never;
    expect(auxWorkerResponse(2, bare, { family: "favourite", action: "read" })).toMatchObject({ result: "refused" });
  });
});

describe("parity-aux favourite copy, move and paste", () => {
  it("copies a favourite's data back and moves it by writing then deleting the old number", () => {
    const held = usbMap([
      [K_SETTING_ID, 3],
      [K_NAME, asciiField("Amp")],
    ]);
    const librarian = recorder(held);
    const editorChannel = recorder();
    const session = { editor: { librarian, editor: editorChannel } } as never;
    const copied = auxWorkerResponse(1, session, { family: "favourite", action: "copy", number: 3 });
    expect(copied).toMatchObject({ ok: true, result: "confirmed" });
    expect(librarian.calls[0]?.command).toBe(CMD_LIB_FAVOURITE_READ);
    const moved = auxWorkerResponse(2, session, { family: "favourite", action: "move", number: 3, by: 1, name: "Amp" });
    expect(moved).toMatchObject({ result: "confirmed" });
    const commands = librarian.calls.map((call) => call.command);
    expect(commands).toContain(CMD_LIB_FAVOURITE_WRITE);
    expect(commands.at(-1)).toBe(CMD_LIB_FAVOURITE_DELETE);
    const writeCall = librarian.calls.find((call) => call.command === CMD_LIB_FAVOURITE_WRITE);
    expect(mapGet(writeCall!.body, K_SETTING_ID)).toBe(5);
    expect(mapGet(librarian.calls.at(-1)!.body, K_SETTING_ID)).toBe(3);
  });

  it("pastes copied favourite data at a number with insert", () => {
    const librarian = recorder();
    const editorChannel = recorder();
    const session = { editor: { librarian, editor: editorChannel } } as never;
    const favourite = usbMap([
      [K_SETTING_ID, 3],
      [K_NAME, asciiField("Amp")],
    ]);
    const pasted = auxWorkerResponse(1, session, {
      family: "favourite",
      action: "paste",
      number: 2,
      name: "Amp",
      insert: true,
      favourite,
    });
    expect(pasted).toMatchObject({ result: "confirmed" });
    expect(librarian.calls[0]?.command).toBe(CMD_LIB_FAVOURITE_WRITE);
    expect(mapGet(librarian.calls[0]!.body, K_INSERT)).toBe(true);
    expect(mapGet(librarian.calls[0]!.body, K_FAVOURITE_DATA)).toBe(favourite);
  });

  it("adds a favourite record by inserting it before the target number", () => {
    const librarian = recorder();
    const editorChannel = recorder();
    const session = { editor: { librarian, editor: editorChannel } } as never;
    const favourite = usbMap([[K_SETTING_ID, 1]]);
    const added = auxWorkerResponse(1, session, {
      family: "favourite",
      action: "add",
      number: 2,
      name: "New Amp",
      favourite,
    });
    expect(added).toMatchObject({ result: "confirmed" });
    expect(mapGet(librarian.calls[0]!.body, K_INSERT)).toBe(true);
    expect(mapGet(librarian.calls[0]!.body, K_FAVOURITE_DATA)).toBe(favourite);
  });
});
