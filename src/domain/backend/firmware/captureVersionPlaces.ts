// Version place mapping of the one-number capture layout: the version region holds places 1..5 per
// number, one version each — A2 Lite, Lite 16, Lite 14, Pedal, Full — and a number belongs to one amp.

import type { StoreEntry } from "../../../shared/types/floorCapture";
import type { CaptureKind } from "../../../shared/types/floorFirmware";

/** Place k of a capture number holds this version; Full sits in the base place (5). */
export const CAPTURE_VERSION_PLACES: Readonly<Record<CaptureKind, number>> = {
  original: 1,
  light16: 2,
  light14: 3,
  pedal: 4,
  full: 5,
};

/** The version place (1..5) of one capture version. */
export function placeOfVersion(version: CaptureKind): number {
  return CAPTURE_VERSION_PLACES[version];
}

/** The capture version one version place (1..5) holds, or null for another place. */
export function versionOfPlace(place: unknown): CaptureKind | null {
  if (typeof place !== "number" || !Number.isInteger(place)) return null;
  for (const [version, number] of Object.entries(CAPTURE_VERSION_PLACES) as [CaptureKind, number][]) {
    if (number === place) return version;
  }
  return null;
}

/** The amp a number already belongs to, from its placed versions' ampId, if any. */
export function numberAmpId(entries: readonly StoreEntry[], number: number): string | undefined {
  const entry = entries.find((item) => item.number === number && typeof item.ampId === "string" && item.ampId);
  return entry?.ampId;
}

/** True when a number holds another amp's capture: a foreign number is not overwritten without confirmation. */
export function foreignNumber(entries: readonly StoreEntry[], number: number, ampId: string): boolean {
  const owner = numberAmpId(entries, number);
  return owner !== undefined && owner !== ampId;
}
