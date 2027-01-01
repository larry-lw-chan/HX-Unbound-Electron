// JSON comparison helpers for the live backup floor port: a key-sorted rendering of a tone and a
// walk that drops the .hlx exporter's `@unnamed` placeholder arrays; canonical tone hashes for the
// restore fingerprints.

import { createHash } from "node:crypto";

import type { PresetPlace } from "../../../shared/types/floorPlaces";
import type { BackupPreset } from "../../../shared/types/floorFiles";
import type { Catalog } from "../../../domain/backend/helix/hlxModels";
import { toneFromPresetBlob } from "../../../domain/backend/floorfiles/tone";

// JSON comparison helpers for the live backup floor port: a key-sorted rendering of a tone and a
// walk that drops the .hlx exporter's `@unnamed` placeholder arrays.

/** A JSON text whose object keys are sorted, so equal tones compare equal. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value as Record<string, unknown>)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`)
      .join(",")}}`;
  return JSON.stringify(value) ?? "null";
}

/** A tone with the exporter's `@unnamed` placeholder arrays left out. */
export function withoutUnnamed(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutUnnamed);
  if (value && typeof value === "object") return withoutUnnamedRecord(value as Record<string, unknown>);
  return value;
}

/** One object's fields, leaving out the `@unnamed` placeholder. */
function withoutUnnamedRecord(value: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (key !== "@unnamed") out[key] = withoutUnnamed(item);
  }
  return out;
}

/** A number rounded so float32 noise does not make equal tones differ. */
function roundedNumber(value: number): number {
  if (!Number.isFinite(value)) return value;
  return Math.abs(value) < 1e-4 ? 0 : Number(value.toPrecision(5));
}

/** A value with every number rounded for tone comparison. */
function roundedValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(roundedValue);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) out[key] = roundedValue(item);
    return out;
  }
  return typeof value === "number" ? roundedNumber(value) : value;
}

/** A stable text of a tone, with `@unnamed` dropped and float noise rounded away. */
export function toneComparable(tone: unknown): string {
  return canonical(roundedValue(withoutUnnamed(tone)));
}

/** The hash a tone's canonical, rounded text compares by. */
export function toneHash(tone: unknown): string {
  return createHash("sha1").update(toneComparable(tone)).digest("hex");
}

/** The hash a preset's canonical tone compares by, stable across a restore rebuild. */
export function toneFingerprint(catalog: Catalog, name: string, blob: Uint8Array): string {
  return toneHash(toneFromPresetBlob(blob, name, catalog).tone);
}

/** A place whose content sum is the canonical tone hash, not the raw blob hash. */
export function tonePlaceFor(
  place: PresetPlace,
  bytes: Uint8Array,
  catalog: Catalog,
  cache: Map<string, string>,
): PresetPlace {
  if (!place.fingerprint) return place;
  const sum = toneFingerprint(catalog, place.name, bytes);
  cache.set(place.fingerprint.contentSum, sum);
  return { ...place, fingerprint: { ...place.fingerprint, contentSum: sum } };
}

/** The canonical tone hash of a raw content sum, reading the place once when it is not cached. */
export async function toneSumFor(
  place: PresetPlace,
  places: { readContent(place: PresetPlace): Promise<Uint8Array | null> },
  catalog: Catalog,
  cache: Map<string, string>,
): Promise<string | null> {
  const raw = place.fingerprint?.contentSum ?? null;
  if (raw === null) return null;
  const known = cache.get(raw);
  if (known) return known;
  const bytes = await places.readContent(place);
  if (!bytes) return raw;
  const sum = toneFingerprint(catalog, place.name, bytes);
  cache.set(raw, sum);
  return sum;
}

/** Recomputes a backup preset's content sum from its tone under the current hash, returning its key. */
export function rebasePresetFingerprint(preset: BackupPreset, bytes: Uint8Array | null): string {
  if (bytes && preset.fingerprint) {
    const document = JSON.parse(new TextDecoder().decode(bytes)) as { data?: { tone?: unknown } };
    if (document.data?.tone) preset.fingerprint.contentSum = toneHash(document.data.tone);
  }
  return preset.fingerprint?.contentSum ?? preset.contentRef;
}
