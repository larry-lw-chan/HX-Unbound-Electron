import { describe, expect, it } from "vitest";

import { emptySimulatedFloor } from "../fixtures/floor-parity/simulatedFloor";
import { presetText, syntheticBackup } from "../fixtures/floor-parity/presets";

describe("standalone parity fixtures", () => {
  it("reports an empty place and refuses a write whose expected fingerprint does not match", () => {
    const floor = emptySimulatedFloor();
    const place = { setlist: 1, number: 1 };
    expect(floor.read(place).state).toBe("empty");
    floor.putPreset(place, "Lead", presetText("Lead"));
    const fingerprint = floor.fingerprint(place);
    expect(fingerprint).not.toBeNull();
    expect(floor.read(place).state).toBe("valid");
    floor.putPreset(place, "Lead", presetText("Lead changed"));
    expect(floor.writePlace(place, "Lead", presetText("New"), fingerprint!)).toEqual({
      result: "refused",
      reason: "The stored place changed before the write.",
    });
  });

  it("keeps a damaged place out of writes and builds a synthetic backup shell", () => {
    const floor = emptySimulatedFloor();
    const place = { setlist: 1, number: 2 };
    floor.damage(place);
    expect(floor.read(place).state).toBe("damaged");
    expect(
      floor.writePlace(place, "New", presetText("New"), { length: 0, saveCount: 0, contentSum: "" }),
    ).toMatchObject({
      result: "refused",
    });
    expect(syntheticBackup("Lead").setlists[0]?.presets[0]?.name).toBe("Lead");
  });
});
