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
