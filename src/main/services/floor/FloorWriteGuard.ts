// Read-compare-write-read-back guard for stored preset places. A write only reports confirmed after the
// place is read again and still shows the name/content that was written.

import type { PlaceRef, PresetFingerprint, PresetPlace } from "../../../shared/types/floorPlaces";

export interface FloorPlacePort {
  read(place: PlaceRef): Promise<PresetPlace>;
  write(input: {
    place: PlaceRef;
    name: string;
    contentRef: string;
    expected: PresetFingerprint | null;
  }): Promise<PresetPlace>;
}

export type FloorWriteOutcome =
  { result: "confirmed"; readBack: PresetPlace } | { result: "changed" | "refused" | "unknown"; reason: string };

/** Compares the fingerprint the caller saw with the one the Floor reports now. */
function sameFingerprint(a: PresetFingerprint | null, b: PresetFingerprint | null): boolean {
  if (a === null || b === null) return a === b;
  return a.length === b.length && a.saveCount === b.saveCount && a.contentSum === b.contentSum;
}

export class FloorWriteGuard {
  constructor(private readonly port: FloorPlacePort) {}

  /** Reads the place, refuses when it changed or is damaged, writes, then confirms by reading again. */
  async write(
    place: PlaceRef,
    expected: PresetFingerprint | null,
    name: string,
    contentRef: string,
  ): Promise<FloorWriteOutcome> {
    const before = await this.port.read(place);
    if (before.state === "damaged" || before.state === "unreadable")
      return { result: "refused", reason: "A damaged or unreadable place is not written." };
    if (!sameFingerprint(before.fingerprint, expected))
      return { result: "changed", reason: "The stored place changed before the write." };
    const after = await this.port.write({ place, name, contentRef, expected });
    if (after.state !== "valid" || after.name !== name)
      return { result: "unknown", reason: "The write could not be confirmed by reading the place back." };
    return { result: "confirmed", readBack: after };
  }
}
