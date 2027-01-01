import { describe, expect, it } from "vitest";

import { extractEntries } from "../../src/domain/backend/floorfiles/extractBackup";
import {
  decodeFavouriteFile,
  decodeFavouritesJson,
  encodeFavouriteFile,
  encodeFavouritesJson,
  favouriteFileOf,
  favouriteFromFile,
  unmakeableFavourites,
} from "../../src/domain/backend/floorfiles/favFile";
import { planRestore } from "../../src/domain/backend/floorplaces/restorePlan";
import type { BackupFavourite, FloorBackup } from "../../src/shared/types/floorFiles";

function backupWith(favourites: BackupFavourite[]): FloorBackup {
  return {
    format: "hxb",
    version: 1,
    setlists: [],
    irs: [],
    settings: [],
    favourites,
    userDefaults: [],
    damaged: [],
    identity: "backup",
  };
}

describe("favourite file codecs", () => {
  it("round-trips a .fav file with the name, its block and its cab", () => {
    const file = encodeFavouriteFile({
      name: "Lead",
      slots: [
        { "@model": "HD2_AmpTest", Drive: 0.6 },
        { "@model": "HD2_CabTest", LowCut: 80 },
      ],
    });
    const decoded = decodeFavouriteFile(file);
    expect(decoded?.name).toBe("Lead");
    expect(decoded?.slots).toHaveLength(2);
    expect(decoded?.slots[0]).toEqual({ "@model": "HD2_AmpTest", Drive: 0.6 });
    expect(decoded?.slots[1]?.["@model"]).toBe("HD2_CabTest");
  });

  it("refuses a .fav file with no name, no block or a gap in its slots", () => {
    expect(decodeFavouriteFile("not json")).toBeNull();
    expect(
      decodeFavouriteFile(JSON.stringify({ data: { meta: {}, favorite: { slot0: { "@model": "x" } } } })),
    ).toBeNull();
    expect(decodeFavouriteFile(JSON.stringify({ data: { meta: { name: "A" } } }))).toBeNull();
    const gap = { data: { meta: { name: "A" }, favorite: { slot0: { "@model": "x" }, slot2: { "@model": "y" } } } };
    expect(decodeFavouriteFile(JSON.stringify(gap))).toBeNull();
    const noModel = { data: { meta: { name: "A" }, favorite: { slot0: { Drive: 0.5 } } } };
    expect(decodeFavouriteFile(JSON.stringify(noModel))).toBeNull();
  });

  it("builds a favourite from a decoded file and names files the catalog cannot make", () => {
    const file = { name: "Lead", slots: [{ "@model": "HD2_AmpTest", Drive: 0.5 }] };
    const favourite = favouriteFromFile(file, 7);
    expect(favourite).toMatchObject({ number: 7, name: "Lead", symbol: "HD2_AmpTest", origin: "fav" });
    expect(favourite.block).toEqual(file.slots[0]);
    expect(
      unmakeableFavourites([file, { name: "Odd", slots: [{ "@model": "HD2_Unknown" }] }], (s) => s === "HD2_AmpTest"),
    ).toEqual(["Odd"]);
  });

  it("round-trips the favourites .json export and refuses a bad document", () => {
    const bytes = encodeFavouritesJson([
      { number: 1, name: "Lead", symbol: "HD2_AmpTest", block: { model: "HD2_AmpTest" } },
      { number: 2, name: "Echo", symbol: "HD2_DelayTransistorTape" },
    ]);
    const decoded = decodeFavouritesJson(bytes);
    expect(decoded?.map((item) => item.name)).toEqual(["Lead", "Echo"]);
    expect(decodeFavouritesJson(JSON.stringify({ format: "other", version: 1, favourites: [] }))).toBeNull();
    expect(decodeFavouritesJson(JSON.stringify({ format: "hxu-favourites", version: 1, favourites: [{}] }))).toBeNull();
  });

  it("writes .fav files on extract that decode back to the favourite", () => {
    const backup = backupWith([
      { name: "Lead", symbol: "HD2_AmpTest", block: { "@model": "HD2_AmpTest", Drive: 0.5 } },
    ]);
    const result = extractEntries(backup, () => null);
    const entry = result.entries.find((item) => item.path === "Favourites/Lead.fav");
    expect(entry).toBeDefined();
    const decoded = decodeFavouriteFile(entry!.bytes);
    expect(decoded?.name).toBe("Lead");
    expect(decoded?.slots[0]?.["@model"]).toBe("HD2_AmpTest");
  });

  it("builds a .fav file from an app favourite with its block and cab", () => {
    const file = favouriteFileOf({
      name: "Lead",
      symbol: "HD2_AmpTest",
      block: { values: { Drive: 0.5 }, cab: { "@model": "HD2_CabTest" } },
    });
    expect(file.name).toBe("Lead");
    expect(file.slots[0]).toMatchObject({ "@model": "HD2_AmpTest", Drive: 0.5 });
    expect(file.slots[1]).toMatchObject({ "@model": "HD2_CabTest" });
    expect(encodeFavouriteFile(file).length).toBeGreaterThan(0);
  });
});

describe("favourite restore planning", () => {
  it("plans a favourite list from the backup and changes nothing when the backup has none", () => {
    const backup = backupWith([{ name: "Lead" }]);
    const same = planRestore(backup, { presets: [], irs: [], settings: [], favouriteNames: ["Lead"] }, ["favourites"]);
    expect(same.units.map((unit) => unit.state)).toEqual(["unchanged"]);
    const changed = planRestore(backup, { presets: [], irs: [], settings: [], favouriteNames: [] }, ["favourites"]);
    expect(changed.units[0]?.state).toBe("write");

    const empty = planRestore(backupWith([]), { presets: [], irs: [], settings: [], favouriteNames: ["Lead"] }, [
      "favourites",
    ]);
    expect(empty.units).toHaveLength(0);
  });
});
