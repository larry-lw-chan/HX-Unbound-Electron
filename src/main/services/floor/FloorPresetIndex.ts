// Fingerprint-confirmed cache of what stored presets hold. A cached record is only used when the
// Floor confirms the same length, save count and content sum; presets written this session are always read again.

import type { PlaceRef, PresetFingerprint } from "../../../shared/types/floorPlaces";
import type { PresetIndexRecord } from "../../../shared/types/floorPresetScan";

/** The cache key for one stored preset place. */
function placeKey(ref: PlaceRef): string {
  return `${ref.setlist}:${ref.number}`;
}

/** True when two fingerprints describe the same Floor preset content. */
function sameFingerprint(a: PresetFingerprint, b: PresetFingerprint): boolean {
  return a.length === b.length && a.saveCount === b.saveCount && a.contentSum === b.contentSum;
}

export class FloorPresetIndex {
  private readonly records = new Map<string, PresetIndexRecord>();
  private readonly written = new Set<string>();

  /** Returns a cached scan record only when its fingerprint still matches and the place was not written. */
  get(ref: PlaceRef, fingerprint: PresetFingerprint): PresetIndexRecord | undefined {
    const key = placeKey(ref);
    if (this.written.has(key)) return undefined;
    const record = this.records.get(key);
    return record && sameFingerprint(record.fingerprint, fingerprint) ? record : undefined;
  }

  /** Stores a freshly read record. */
  set(record: PresetIndexRecord): void {
    const key = placeKey(record);
    this.written.delete(key);
    this.records.set(key, record);
  }

  /** Marks a place as written during this connection so its cached record is no longer trusted. */
  noteWritten(ref: PlaceRef): void {
    this.written.add(placeKey(ref));
  }

  /** Drops every record for a new connection. */
  reset(): void {
    this.records.clear();
    this.written.clear();
  }
}
