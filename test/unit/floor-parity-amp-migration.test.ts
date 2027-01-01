import { describe, expect, it } from "vitest";

import {
  legacyAmpCaptures,
  legacyCaptureLayout,
  planCaptureMigration,
  planLegacyAmpMigration,
} from "../../src/domain/backend/firmware/captureMigration";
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

describe("legacy amp captures into the one-number layout", () => {
  const legacy: StoreEntry = { number: 6, kind: "light16", name: "Amp Lite 16", identity: "sha-16", ampId: "amp-1" };

  it("lists file-n captures and plans them into their version place", () => {
    expect(legacyAmpCaptures([legacy])).toEqual([
      { number: 6, version: "light16", name: "Amp Lite 16", identity: "sha-16", ampId: "amp-1" },
    ]);
    expect(legacyAmpCaptures([{ ...legacy, place: 2 }])).toEqual([]);
    const plan = planLegacyAmpMigration([legacy]);
    expect(plan.needsConfirm).toBe(false);
    expect(plan.rows[0]).toMatchObject({ number: 6, version: "light16", place: 2, state: "planned" });
  });

  it("requires the replace confirmation for unknown content in the target place", () => {
    const entries: StoreEntry[] = [
      legacy,
      { number: 6, kind: "light16", place: 2, name: "Unknown", identity: "sha-x", ampId: "amp-1" },
    ];
    const blocked = planLegacyAmpMigration(entries);
    expect(blocked.needsConfirm).toBe(true);
    expect(blocked.rows[0]).toMatchObject({
      state: "blocked",
      replaces: "Unknown",
      detail: "Place 2 at number 6 holds Unknown; replacing it needs confirmation.",
    });
    const confirmed = planLegacyAmpMigration(entries, { confirm: true });
    expect(confirmed.needsConfirm).toBe(false);
    expect(confirmed.rows[0]).toMatchObject({ state: "planned", replaces: "Unknown" });
  });

  it("never migrates onto another amp's number and skips an already placed version", () => {
    const foreign = planLegacyAmpMigration([
      legacy,
      { number: 6, kind: "original", place: 1, name: "Other", identity: "sha-o", ampId: "amp-2" },
    ]);
    expect(foreign.rows[0]?.state).toBe("blocked");
    expect(foreign.rows[0]?.detail).toContain("belongs to another amp (Other)");
    expect(foreign.needsConfirm).toBe(false);
    const placed = planLegacyAmpMigration([
      legacy,
      { number: 6, kind: "light16", place: 2, name: "Amp Lite 16", identity: "sha-16", ampId: "amp-1" },
    ]);
    expect(placed.rows[0]?.state).toBe("already");
  });
});
