import { describe, expect, it } from "vitest";

import { planRestore, writeUnits } from "../../src/domain/backend/floorplaces/restorePlan";
import type { FloorBackup } from "../../src/shared/types/floorFiles";

const backup: FloorBackup = {
  format: "hxb",
  version: 1,
  setlists: [
    {
      index: 0,
      name: "Setlist 1",
      presets: [
        {
          setlist: 0,
          number: 0,
          name: "Lead",
          contentRef: "lead.hlx",
          fingerprint: { length: 3000, saveCount: 1, contentSum: "aaa" },
        },
      ],
    },
  ],
  irs: [{ slot: 2, name: "Cab", hash: "ir-a", contentRef: "cab.wav" }],
  settings: [
    { identifier: "15", name: "Tempo", kind: "number", value: 120 },
    { identifier: "7", name: "Phantom", kind: "boolean", value: false },
    { identifier: "203", name: "Global EQ", kind: "boolean", value: true },
  ],
  favourites: [{ name: "Fav A" }],
  userDefaults: [],
  damaged: [],
  identity: "abc",
};

describe("restore planning", () => {
  it("writes only differing places and leaves equal ones unchanged", () => {
    const plan = planRestore(
      backup,
      {
        presets: [{ setlist: 0, number: 0, fingerprint: "aaa" }],
        irs: [],
        settings: [],
        favouriteNames: [],
      },
      ["presets", "irs"],
    );
    expect(plan.units.map((unit) => unit.state)).toEqual(["unchanged", "write"]);
    expect(writeUnits(plan)).toHaveLength(1);
  });

  it("names settings that must not be written and compares known settings", () => {
    const plan = planRestore(
      backup,
      {
        presets: [],
        irs: [],
        settings: [{ identifier: "15", value: 100 }],
        favouriteNames: [],
      },
      ["settings"],
    );
    const setting = plan.units.find((unit) => unit.identifier === "15");
    const phantom = plan.units.find((unit) => unit.identifier === "7");
    expect(setting?.state).toBe("write");
    expect(phantom?.state).toBe("skipped");
    expect(phantom?.reason).toBe("on-the-floor");
    expect(plan.units.find((unit) => unit.identifier === "203")?.state).toBe("write");
  });

  it("replaces a damaged place but skips damaged entries inside the backup", () => {
    const damagedBackup = { ...backup, damaged: [{ setlist: 0, number: 1, name: "Bad", bytesHex: "00" }] };
    const plan = planRestore(
      damagedBackup,
      {
        presets: [{ setlist: 0, number: 0, fingerprint: null, damaged: true }],
        irs: [],
        settings: [],
        favouriteNames: [],
      },
      ["presets"],
    );
    const lead = plan.units.find((unit) => unit.name === "Lead");
    const bad = plan.units.find((unit) => unit.name === "Bad");
    expect(lead).toMatchObject({ state: "write", expected: "damaged" });
    expect(bad).toMatchObject({ state: "skipped", reason: "damaged in the backup" });
    expect(writeUnits(plan).map((unit) => unit.name)).toEqual(["Lead"]);
  });

  it("plans favourites and reports when the Floor list already matches", () => {
    const current = { presets: [], irs: [], settings: [], favouriteNames: ["Fav A"] };
    expect(planRestore(backup, current, ["favourites"]).units[0]?.state).toBe("unchanged");
    expect(planRestore(backup, { ...current, favouriteNames: [] }, ["favourites"]).units[0]?.state).toBe("write");
  });

  it("rebuilds a differing favourite list, naming the removed favourites, and leaves an empty backup alone", () => {
    const current = { presets: [], irs: [], settings: [], favouriteNames: ["Fav A", "Floor Only"] };
    const plan = planRestore(backup, current, ["favourites"]);
    const removals = plan.units.filter((unit) => unit.removeFavourite);
    expect(removals.map((unit) => unit.name)).toEqual(["Fav A", "Floor Only"]);
    const writes = plan.units.filter((unit) => unit.kind === "favourite" && !unit.removeFavourite);
    expect(writes.map((unit) => unit.name)).toEqual(["Fav A"]);
    expect(plan.units.findIndex((unit) => unit.removeFavourite)).toBeLessThan(
      plan.units.findIndex((unit) => unit.kind === "favourite" && !unit.removeFavourite),
    );

    const empty = planRestore({ ...backup, favourites: [] }, current, ["favourites"]);
    expect(empty.units.filter((unit) => unit.kind === "favourite")).toEqual([]);
  });

  it("plans setlist names and user defaults", () => {
    const withDefaults = {
      ...backup,
      userDefaults: [{ key: { primaryModel: "HD2_AmpX" }, values: { gain: 1 } }],
    };
    const plan = planRestore(
      withDefaults,
      { presets: [], irs: [], settings: [], favouriteNames: [], setlistNames: ["Old name"], userDefaultKeys: [] },
      ["setlistNames", "userDefaults"],
    );
    expect(plan.units.find((unit) => unit.kind === "setlistName")).toMatchObject({
      state: "write",
      expected: "Old name",
    });
    expect(plan.units.find((unit) => unit.kind === "userDefault")).toMatchObject({ state: "write" });
    const same = planRestore(
      withDefaults,
      {
        presets: [],
        irs: [],
        settings: [],
        favouriteNames: [],
        setlistNames: ["Setlist 1"],
        userDefaultKeys: [JSON.stringify({ primaryModel: "HD2_AmpX" })],
      },
      ["setlistNames", "userDefaults"],
    );
    expect(same.units.every((unit) => unit.state === "unchanged")).toBe(true);
  });
});
