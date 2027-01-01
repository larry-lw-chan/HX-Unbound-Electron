import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  decodeFavouriteFile,
  decodeFavouritesJson,
  encodeFavouriteFile,
} from "../../src/domain/backend/floorfiles/favFile";
import type { LibraryChoice } from "../../src/shared/ipc/contracts";
import type { Favourite } from "../../src/shared/types/floorAux";
import type { DialogAdapter, OpenDialogOptions, SaveDialogOptions } from "../../src/main/services/LibraryDialogService";
import { chooseFavouritesFile } from "../../src/main/services/LibraryFavouriteDialogs";

function tempDir(): string {
  return mkdtempSync(path.join(tmpdir(), "hx-favourites-"));
}

function fakeDialogs(
  options: { open?: string[][]; save?: string[] } = {},
): DialogAdapter & { openCalls: OpenDialogOptions[]; saveCalls: SaveDialogOptions[] } {
  const open = [...(options.open ?? [])];
  const save = [...(options.save ?? [])];
  const openCalls: OpenDialogOptions[] = [];
  const saveCalls: SaveDialogOptions[] = [];
  return {
    openCalls,
    saveCalls,
    async showOpenDialog(_window: unknown, asked: OpenDialogOptions) {
      openCalls.push(asked);
      const files = open.shift();
      return files ? { canceled: false, filePaths: files } : { canceled: true, filePaths: [] };
    },
    async showSaveDialog(_window: unknown, asked: SaveDialogOptions) {
      saveCalls.push(asked);
      const file = save.shift();
      return file ? { canceled: false, filePath: file } : { canceled: true };
    },
  };
}

const lead: Favourite = {
  number: 1,
  name: "Lead",
  symbol: "HD2_AmpTest",
  block: { "@model": "HD2_AmpTest", Drive: 0.6 },
};
const echo: Favourite = {
  number: 2,
  name: "Echo",
  symbol: "HD2_DelayTransistorTape",
  block: { "@model": "HD2_DelayTransistorTape" },
};

describe("favourites file dialogs", () => {
  it("exports the favourites .json after the player picks the file", async () => {
    const dir = tempDir();
    const target = path.join(dir, "mine.json");
    const dialogs = fakeDialogs({ save: [target] });
    const messages = await chooseFavouritesFile(dialogs, null, {
      kind: "exportFavourites",
      favourites: [lead, echo],
    } as LibraryChoice);
    expect(messages[0]).toMatchObject({ type: "notice" });
    expect(dialogs.saveCalls[0]?.defaultPath).toBe("hx-favourites.json");
    expect(decodeFavouritesJson(readFileSync(target, "utf8"))?.map((item) => item.name)).toEqual(["Lead", "Echo"]);
  });

  it("writes one favourite as a .fav file named after it", async () => {
    const dir = tempDir();
    const target = path.join(dir, "lead.fav");
    const messages = await chooseFavouritesFile(fakeDialogs({ save: [target] }), null, {
      kind: "exportFavourite",
      favourite: lead,
    } as LibraryChoice);
    expect(messages[0]).toMatchObject({ type: "notice" });
    expect(decodeFavouriteFile(readFileSync(target, "utf8"))?.name).toBe("Lead");
  });

  it("writes a .fav per favourite into a folder without replacing files already there", async () => {
    const dir = tempDir();
    writeFileSync(path.join(dir, "Lead.fav"), "existing");
    const messages = await chooseFavouritesFile(fakeDialogs({ open: [[dir]] }), null, {
      kind: "favExport",
      favourites: [lead, echo],
    } as LibraryChoice);
    expect(messages[0]).toMatchObject({ type: "notice" });
    expect(readFileSync(path.join(dir, "Lead.fav"), "utf8")).toBe("existing");
    expect(readdirSync(dir).sort()).toEqual(["Echo.fav", "Lead (2).fav", "Lead.fav"]);
  });

  it("imports the chosen .fav and .json files and names the ones it cannot read", async () => {
    const dir = tempDir();
    const good = path.join(dir, "Lead.fav");
    writeFileSync(good, encodeFavouriteFile({ name: "Lead", slots: [{ "@model": "HD2_AmpTest", Drive: 0.5 }] }));
    const json = path.join(dir, "all.json");
    writeFileSync(json, JSON.stringify({ format: "hxu-favourites", version: 1, favourites: [echo] }));
    const bad = path.join(dir, "bad.fav");
    writeFileSync(bad, "not a favourite");
    const messages = await chooseFavouritesFile(fakeDialogs({ open: [[good, json, bad]] }), null, {
      kind: "importFavourites",
    } as LibraryChoice);
    const imported = messages.find((message) => message.type === "favouritesImport");
    expect(imported).toBeDefined();
    const list = (imported as unknown as { favourites: Favourite[] }).favourites;
    expect(list.map((item) => item.name)).toEqual(["Lead", "Echo"]);
    expect(messages.some((message) => message.type === "notice" && message.text.includes("bad.fav"))).toBe(true);
  });

  it("does nothing while the player cancels the dialog", async () => {
    expect(
      await chooseFavouritesFile(fakeDialogs(), null, {
        kind: "exportFavourites",
        favourites: [lead],
      } as LibraryChoice),
    ).toEqual([]);
    expect(await chooseFavouritesFile(fakeDialogs(), null, { kind: "importFavourites" } as LibraryChoice)).toEqual([]);
    expect(existsSync(path.join(tmpdir(), "never-written"))).toBe(false);
  });
});
