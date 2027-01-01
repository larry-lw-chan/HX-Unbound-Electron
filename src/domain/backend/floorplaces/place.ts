// Stored-place DTO validators and builders. Values that cross the page boundary stay untrusted until
// these guards accept them, and every builder returns a complete record with its place identity intact.

import type { PlaceRef, PlaceState, PresetFingerprint, PresetPlace } from "../../../shared/types/floorPlaces";

const STATES: readonly string[] = ["empty", "valid", "damaged", "unreadable"];

/** True for a non-null JSON object. */
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** True for a zero-based integer index. */
function index(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/** True for a complete fingerprint: a length, a save count and a content sum. */
function fingerprint(value: unknown): value is PresetFingerprint {
  if (!record(value)) return false;
  return (
    index(value.length) && index(value.saveCount) && typeof value.contentSum === "string" && value.contentSum.length > 0
  );
}

/** True for a reference to one setlist place. */
export function isPlaceRef(value: unknown): value is PlaceRef {
  return record(value) && index(value.setlist) && index(value.number);
}

/** True for a preset fingerprint as the Floor reports it. */
export function isPresetFingerprint(value: unknown): value is PresetFingerprint {
  return fingerprint(value);
}

/** True for one stored-place record of a setlist listing. */
export function isPresetPlace(value: unknown): value is PresetPlace {
  if (!isPlaceRef(value)) return false;
  const item = value as unknown as Record<string, unknown>;
  return (
    typeof item.state === "string" &&
    STATES.includes(item.state) &&
    typeof item.name === "string" &&
    (item.fingerprint === null || fingerprint(item.fingerprint)) &&
    (item.contentRef === undefined || typeof item.contentRef === "string")
  );
}

/** True when two fingerprints describe the same stored content; two missing fingerprints match. */
export function samePresetFingerprint(a: PresetFingerprint | null, b: PresetFingerprint | null): boolean {
  if (a === null || b === null) return a === b;
  return a.length === b.length && a.saveCount === b.saveCount && a.contentSum === b.contentSum;
}

/** Returns the stable map or message key for a place. */
export function placeKey(place: PlaceRef): string {
  return `${place.setlist}:${place.number}`;
}

/** Returns the empty-place record for a location. */
export function emptyPlace(place: PlaceRef): PresetPlace {
  return { ...place, state: "empty", name: "", fingerprint: null };
}

/** Builds the record a read produced; only an empty place may have no fingerprint. */
export function placeFromRead(
  place: PlaceRef,
  read: { state: PlaceState; name: string; fingerprint?: PresetFingerprint | null; contentRef?: string },
): PresetPlace {
  if (read.state === "empty") return emptyPlace(place);
  if (!read.fingerprint) throw new Error("A read place that holds content needs its fingerprint.");
  const { contentRef, ...rest } = read;
  return { ...place, ...rest, fingerprint: read.fingerprint, ...(contentRef === undefined ? {} : { contentRef }) };
}
