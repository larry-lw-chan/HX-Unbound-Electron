import { describe, expect, it } from "vitest";

import { backupIdentity, buildBackup } from "../../src/domain/backend/floorplaces/backupPlan";
import type { PresetPlace } from "../../src/shared/types/floorPlaces";

const valid: PresetPlace = {
  setlist: 0,
  number: 0,
  state: "valid",
  name: "Lead",
  fingerprint: { length: 3000, saveCount: 1, contentSum: "abc" },
};

describe("backup assembly", () => {
  it("keeps valid presets by place and leaves empty places out", () => {
    const empty: PresetPlace = { setlist: 0, number: 1, state: "empty", name: "", fingerprint: null };
    const backup = buildBackup({
      setlists: [
        {
          index: 0,
          name: "Setlist 1",
          places: [
            { place: valid, contentRef: "preset-0-0.hlx" },
            { place: empty, contentRef: null },
          ],
        },
      ],
      irs: [],
      settings: [],
      favourites: [],
      userDefaults: [],
      damaged: [],
    });
    expect(backup.setlists[0]?.name).toBe("Setlist 1");
    expect(backup.setlists[0]?.presets).toHaveLength(1);
    expect(backup.setlists[0]?.presets[0]).toMatchObject({
      setlist: 0,
      number: 0,
      name: "Lead",
      contentRef: "preset-0-0.hlx",
    });
    expect(backup.identity).toMatch(/^[0-9a-f]{16}$/);
  });

  it("keeps damaged entries and excludes their places from the preset list", () => {
    const backup = buildBackup({
      setlists: [{ index: 0, name: "Setlist 1", places: [{ place: valid, contentRef: "preset-0-0.hlx" }] }],
      irs: [],
      settings: [],
      favourites: [],
      userDefaults: [],
      damaged: [{ setlist: 0, number: 0, name: "Lead", bytesHex: "0011" }],
    });
    expect(backup.setlists[0]?.presets).toHaveLength(0);
    expect(backup.damaged).toHaveLength(1);
  });

  it("makes the identity depend on the backup content", () => {
    const base = {
      format: "hxb" as const,
      version: 1,
      setlists: [],
      irs: [],
      settings: [],
      favourites: [],
      userDefaults: [],
      damaged: [],
    };
    const first = backupIdentity(base);
    const second = backupIdentity({ ...base, favourites: [{ name: "Lead" }] });
    expect(first).not.toBe(second);
  });
});
