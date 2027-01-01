// Builds the one-number amp view: the store list grouped by number with every version's place and
// state (onFloor, damaged, foreign, unsupported, or a queued version the player still has to send).

import type { AmpNumber, AmpNumberState, AmpNumberVersion, StoreEntry } from "../../../shared/types/floorCapture";
import type { CaptureKind } from "../../../shared/types/floorFirmware";
import { placeOfVersion } from "./captureVersionPlaces";
import { sha256 } from "../session/sha256";

/** A version the player has asked to send (or knows is missing) for an amp number. */
interface PendingAmpVersion {
  ampId?: string;
  number: number;
  version: CaptureKind;
  state?: "toSend" | "missing" | "madeAgain";
}

export interface AmpNumberInput {
  entries: readonly StoreEntry[];
  pending?: readonly PendingAmpVersion[];
  /** The firmware has no version region: every number is shown as unsupported. */
  unsupported?: boolean;
}

/** Groups the store list by number into the one-number amp view, adding queued versions as their own state. */
export function buildAmpNumbers(input: AmpNumberInput): AmpNumber[] {
  const byNumber = new Map<number, StoreEntry[]>();
  for (const entry of input.entries) byNumber.set(entry.number, [...(byNumber.get(entry.number) ?? []), entry]);
  for (const pending of input.pending ?? []) {
    if (!byNumber.has(pending.number)) byNumber.set(pending.number, []);
  }
  return [...byNumber.entries()]
    .sort(([left], [right]) => left - right)
    .map(([number, entries]) => ampNumber(input, number, entries));
}

/** Combines the store entries and queued versions of one number into its amp number. */
function ampNumber(input: AmpNumberInput, number: number, entries: readonly StoreEntry[]): AmpNumber {
  const pending = (input.pending ?? []).filter((item) => item.number === number);
  const ampIds = [...new Set(entries.map((entry) => entry.ampId).filter((id): id is string => Boolean(id)))];
  const state = numberState(input, entries, pending, ampIds);
  const versions: AmpNumberVersion[] = entries.map((entry) => {
    const version = entry.version ?? entry.kind;
    return {
      version,
      place: entry.place ?? placeOfVersion(version),
      state: state === "unsupported" ? "unsupported" : entry.damaged ? "damaged" : "onFloor",
    };
  });
  const queued: AmpNumberVersion[] = pending
    .filter((item) => !versions.some((present) => present.version === item.version))
    .map((item) => ({ version: item.version, place: placeOfVersion(item.version), state: item.state ?? "toSend" }));
  const pendingAmpId = pending.find((item) => item.ampId)?.ampId;
  const ampId = ampIds.length === 1 ? ampIds[0] : ampIds.length === 0 ? pendingAmpId : undefined;
  return { ...(ampId ? { ampId } : {}), number, versions: [...versions, ...queued], state };
}

/** The most serious state of one number: unsupported, foreign, damaged, queued, or plainly on the Floor. */
function numberState(
  input: AmpNumberInput,
  entries: readonly StoreEntry[],
  pending: readonly PendingAmpVersion[],
  ampIds: readonly string[],
): AmpNumberState {
  if (input.unsupported) return "unsupported";
  if (ampIds.length > 1) return "foreign";
  if (entries.some((entry) => entry.damaged)) return "damaged";
  if (pending.length > 0) return pending[0]?.state ?? "toSend";
  return "onFloor";
}

/** Stable 32-bit amplifier identity of a library capture: the first 8 hex digits of its identity. */
export function ampIdOfIdentity(identity: string): string {
  const hex = identity.toLowerCase().replace(/[^0-9a-f]/g, "");
  if (hex.length >= 8) return hex.slice(0, 8);
  return sha256(new TextEncoder().encode(identity)).slice(0, 8);
}
