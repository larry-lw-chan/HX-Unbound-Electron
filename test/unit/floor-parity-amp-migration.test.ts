import { describe, expect, it } from "vitest";

import { legacyCaptureLayout, planCaptureMigration } from "../../src/domain/backend/firmware/captureMigration";
import type { StoreEntry } from "../../src/shared/types/floorCapture";
import { profileState } from "../fixtures/floor-firmware/FloorSimulator";

const state = profileState("all-kinds-store");

describe("legacy amp migration", () => {
  it("detects the legacy layout when store entries carry no version place", () => {
    const legacy: StoreEntry[] = [{ number: 6, kind: "original", name: "Amp", identity: "sha-1" }];
    expect(legacyCaptureLayout(legacy)).toBe(true);
    expect(legacyCaptureLayout([{ ...legacy[0]!, place: 1 }])).toBe(false);
    expect(legacyCaptureLayout([])).toBe(false);
  });

  it("plans a legacy Lite capture at its number and confirms against the same identity", () => {
    const plan = planCaptureMigration({
      jobId: "job",
      state,
      entries: [],
      candidates: [{ captureId: "amp-1", version: "original", fromIrSlot: 6, identity: "sha-1" }],
    });
    expect(plan.rows[0]).toMatchObject({ preflight: "planned", toStoreNumber: 6, targetPlace: 1 });
  });

  it("never overwrites unknown content: a different capture at the number is a conflict", () => {
    const plan = planCaptureMigration({
      jobId: "job",
      state,
      entries: [{ number: 6, kind: "original", name: "Unknown", identity: "other-sha" }],
      candidates: [{ captureId: "amp-1", version: "original", fromIrSlot: 6, identity: "sha-1" }],
    });
    const row = plan.rows[0];
    expect(row?.preflight).toBe("conflict");
    expect(row?.state).toBe("blocked");
    expect(row?.detail).toContain("holds another capture");
  });

  it("requires a full read first and leaves Full captures alone", () => {
    const unread = planCaptureMigration({
      jobId: "job",
      state,
      entries: null,
      candidates: [{ captureId: "amp-1", version: "light16", fromIrSlot: 6, identity: "sha-1" }],
    });
    expect(unread.rows[0]?.preflight).toBe("requires-read-back");
    const full = planCaptureMigration({
      jobId: "job",
      state,
      entries: [],
      candidates: [{ captureId: "amp-1", version: "full", fromIrSlot: 6, identity: "sha-1" }],
    });
    expect(full.rows[0]?.preflight).toBe("not-movable");
  });
});
