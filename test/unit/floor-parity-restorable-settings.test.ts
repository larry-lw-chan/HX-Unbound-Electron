import { describe, expect, it } from "vitest";

import {
  NOT_THE_PLAYERS,
  ON_THE_FLOOR,
  RESTORED_SETTINGS,
  classifySetting,
} from "../../src/domain/backend/floorplaces/restorableSettings";

describe("restorable settings classification", () => {
  it("accepts known settings of the right kind and range, including the Global EQ", () => {
    expect(classifySetting(203, true)).toEqual({ write: true, value: true });
    expect(classifySetting(199, 20)).toEqual({ write: true, value: 20 });
    expect(classifySetting(202, 2)).toEqual({ write: true, value: 2 });
    expect(classifySetting(15, 120)).toEqual({ write: true, value: 120 });
  });

  it("names the settings that must not be written", () => {
    expect(classifySetting(7, false)).toEqual({ write: false, disposition: "on-the-floor" });
    expect(classifySetting(16, 1)).toEqual({ write: false, disposition: "not-the-players" });
    expect(classifySetting(58, 1)).toEqual({ write: false, disposition: "unbound" });
    expect(classifySetting(9999, 1)).toEqual({ write: false, disposition: "unknown" });
    expect(classifySetting(203, 1)).toEqual({ write: false, disposition: "wrong-kind" });
    expect(classifySetting(202, 1.5)).toEqual({ write: false, disposition: "wrong-kind" });
    expect(classifySetting(199, 5)).toEqual({ write: false, disposition: "out-of-range" });
    expect(classifySetting(15, Number.NaN)).toEqual({ write: false, disposition: "wrong-kind" });
  });

  it("keeps the table and the only-on-the-Floor / not-the-player sets disjoint", () => {
    for (const number of RESTORED_SETTINGS.keys()) {
      expect(ON_THE_FLOOR.has(number)).toBe(false);
      expect(NOT_THE_PLAYERS.has(number)).toBe(false);
    }
  });
});
