import { describe, expect, it } from "vitest";

import { backupAvailability } from "../../src/domain/backend/floorplaces/backupAvailability";
import { profileState } from "../fixtures/floor-firmware/FloorSimulator";

describe("backup availability", () => {
  it("allows a connected, currently identified Floor", () => {
    expect(backupAvailability(true, profileState("all-kinds-store"))).toEqual({ available: true });
  });

  it("states why a missing or unusable Floor cannot take part", () => {
    expect(backupAvailability(false, null)).toEqual({ available: false, reason: "The Floor is not connected." });
    expect(backupAvailability(true, null)).toMatchObject({ available: false });
    expect(backupAvailability(true, { status: "unavailable", reason: "The Floor has not been read." })).toEqual({
      available: false,
      reason: "The Floor has not been read.",
    });
    expect(backupAvailability(true, { status: "malformed", reason: "bad answer" })).toEqual({
      available: false,
      reason: "bad answer",
    });
  });
});
