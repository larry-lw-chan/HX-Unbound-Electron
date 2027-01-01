import { describe, expect, it } from "vitest";

import { FloorPresetIndex } from "../../src/main/services/floor/FloorPresetIndex";
import { PresetUsageScan, type PresetScanPort } from "../../src/main/services/floor/PresetUsageScan";
import type { PlaceRef, PresetFingerprint, PresetPlace } from "../../src/shared/types/floorPlaces";

function keyOf(place: PlaceRef): string {
  return `${place.setlist}:${place.number}`;
}

function fingerprintOf(text: string, saveCount = 1): PresetFingerprint {
  return { length: text.length, saveCount, contentSum: `sum-${text.length}-${saveCount}` };
}

function captureText(capture: number): string {
  return JSON.stringify({
    data: { tone: { dsp0: { block0: { "@model": "HD2_AmpNAMLite", Model: capture } } } },
  });
}

class FakeScanFloor implements PresetScanPort {
  readonly places = new Map<string, { place: PresetPlace; bytes: Uint8Array | null }>();
  readonly reads: string[] = [];

  /** Adds one stored place with its content bytes. */
  put(number: number, name: string, text: string | null, saveCount = 1): void {
    const place: PresetPlace = {
      setlist: 0,
      number,
      state: text === null ? "unreadable" : "valid",
      name,
      fingerprint: text === null ? null : fingerprintOf(text, saveCount),
    };
    this.places.set(keyOf(place), { place, bytes: text === null ? null : new TextEncoder().encode(text) });
  }

  /** Adds a place the Floor already marks as damaged. */
  damage(number: number, name: string): void {
    const place: PresetPlace = {
      setlist: 0,
      number,
      state: "damaged",
      name,
      fingerprint: fingerprintOf("damaged"),
    };
    this.places.set(keyOf(place), { place, bytes: null });
  }

  async setlistNames(): Promise<string[]> {
    return ["Setlist 1"];
  }

  async list(setlist: number): Promise<PresetPlace[]> {
    return [...this.places.values()]
      .filter((item) => item.place.setlist === setlist)
      .map((item) => item.place)
      .sort((a, b) => a.number - b.number);
  }

  async readContent(place: PlaceRef): Promise<Uint8Array | null> {
    this.reads.push(keyOf(place));
    return this.places.get(keyOf(place))?.bytes ?? null;
  }
}

describe("whole-library preset usage scan", () => {
  it("trusts a cached record only while the Floor confirms the fingerprint", async () => {
    const floor = new FakeScanFloor();
    floor.put(0, "Lead", captureText(5));
    const index = new FloorPresetIndex();
    const scan = new PresetUsageScan(floor, index);

    const first = await scan.scan();
    expect(first.records[0]?.captureNumbers).toEqual([5]);
    expect(floor.reads).toEqual(["0:0"]);
    const second = await scan.scan();
    expect(second.records[0]?.captureNumbers).toEqual([5]);
    expect(floor.reads).toEqual(["0:0"]);

    floor.put(0, "Lead", captureText(7), 2);
    const third = await scan.scan();
    expect(third.records[0]?.captureNumbers).toEqual([7]);
    expect(floor.reads).toEqual(["0:0", "0:0"]);
  });

  it("re-reads a preset written this connection even when its fingerprint matches", async () => {
    const floor = new FakeScanFloor();
    floor.put(0, "Lead", captureText(5));
    const index = new FloorPresetIndex();
    const scan = new PresetUsageScan(floor, index);

    await scan.scan();
    index.noteWritten({ setlist: 0, number: 0 });
    const after = await scan.scan();
    expect(after.records[0]?.captureNumbers).toEqual([5]);
    expect(floor.reads).toEqual(["0:0", "0:0"]);
  });

  it("blocks on an unreadable preset and counts a damaged one as a possible IR user only", async () => {
    const floor = new FakeScanFloor();
    floor.put(0, "Lead", captureText(5));
    floor.damage(1, "Broken");
    floor.put(2, "Gone", null);
    const scan = new PresetUsageScan(floor, new FloorPresetIndex());

    const result = await scan.scan();
    expect(result.complete).toBe(false);
    expect(result.blocked).toEqual(["Gone"]);

    const capture = scan.report(result, { captureNumber: 5 });
    expect(capture).toMatchObject({ captureNumber: 5, users: ["Lead"], blocked: ["Gone"], complete: false });
    const damagedCapture = scan.report(result, { captureNumber: 6 });
    expect(damagedCapture.users).toEqual([]);

    const ir = scan.report(result, { irSlot: 3 });
    expect(ir.users).toEqual(["Broken"]);
    expect(ir.complete).toBe(false);
  });

  it("never reports a complete answer when the scan was cancelled", async () => {
    const floor = new FakeScanFloor();
    floor.put(0, "Lead", captureText(5));
    floor.put(1, "Rhythm", captureText(6));
    const scan = new PresetUsageScan(floor, new FloorPresetIndex());

    let checks = 0;
    const result = await scan.scan({ cancelled: () => checks++ > 0 });
    expect(checks).toBe(2);
    expect(result.cancelled).toBe(true);
    expect(result.complete).toBe(false);
    expect(scan.report(result, { captureNumber: 5 }).complete).toBe(false);
  });
});
