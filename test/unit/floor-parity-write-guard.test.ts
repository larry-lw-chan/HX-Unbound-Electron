import { describe, expect, it, vi } from "vitest";

import { FloorWriteGuard } from "../../src/main/services/floor/FloorWriteGuard";
import type { PresetFingerprint, PresetPlace } from "../../src/shared/types/floorPlaces";

const place = { setlist: 1, number: 1 };
const fingerprint: PresetFingerprint = { length: 10, saveCount: 1, contentSum: "abc" };

function stored(overrides: Partial<PresetPlace> = {}): PresetPlace {
  return { ...place, state: "valid", name: "Lead", fingerprint, ...overrides };
}

describe("FloorWriteGuard", () => {
  it("refuses without writing when the stored fingerprint changed", async () => {
    const write = vi.fn();
    const guard = new FloorWriteGuard({
      read: async () => stored({ fingerprint: { ...fingerprint, saveCount: 2 } }),
      write,
    });
    expect(await guard.write(place, fingerprint, "Lead", "/tmp/a.hlx")).toMatchObject({ result: "changed" });
    expect(write).not.toHaveBeenCalled();
  });

  it("refuses to write a damaged place", async () => {
    const write = vi.fn();
    const guard = new FloorWriteGuard({ read: async () => stored({ state: "damaged" }), write });
    expect(await guard.write(place, fingerprint, "Lead", "/tmp/a.hlx")).toMatchObject({ result: "refused" });
    expect(write).not.toHaveBeenCalled();
  });

  it("confirms only after the read-back shows the written name", async () => {
    const guard = new FloorWriteGuard({ read: async () => stored(), write: async () => stored({ name: "Saved" }) });
    expect(await guard.write(place, fingerprint, "Saved", "/tmp/a.hlx")).toMatchObject({ result: "confirmed" });
  });

  it("reports unknown when the read-back does not show what was written", async () => {
    const guard = new FloorWriteGuard({ read: async () => stored(), write: async () => stored({ name: "Old" }) });
    expect(await guard.write(place, fingerprint, "Saved", "/tmp/a.hlx")).toMatchObject({ result: "unknown" });
  });
});
