// Tempo destination: Tempo Select is the Floor's setting 14 (0 per snapshot, 1 per preset, 2 global),
// with the one global tempo in setting 15. A preset's tempo lives in the preset or its snapshots.

import type { ServerMessage } from "../../../shared/protocol/messages";
import { isRecord } from "../catalog/catalogRecord";
import type { LiveHost } from "./liveTypes";

export type TempoDestination = "snapshot" | "preset" | "global";

const DESTINATIONS: readonly TempoDestination[] = ["snapshot", "preset", "global"];

/** The tempo destination named by Tempo Select's value, or null for an unknown or absent answer. */
export function tempoDestinationOf(value: unknown): TempoDestination | null {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value >= DESTINATIONS.length) return null;
  return DESTINATIONS[value] ?? null;
}

/** True for one of the three tempo destination names. */
function isTempoDestination(value: unknown): value is TempoDestination {
  return value === "snapshot" || value === "preset" || value === "global";
}

/** What the destination means in words for the player. */
export function tempoDestinationMeans(destination: TempoDestination): string {
  if (destination === "snapshot") return "Each snapshot keeps a tempo of its own.";
  if (destination === "preset") return "Each preset keeps one tempo for all its snapshots.";
  return "One tempo is used for every preset.";
}

/** True when the preset's own tempo can be set: not when Tempo Select is Global or unknown. */
export function canSetTempo(destination: TempoDestination | null): boolean {
  return destination === "snapshot" || destination === "preset";
}

/** The tempo destination the host last recorded, or null while unknown. */
function tempoDestinationState(host: Pick<LiveHost, "state">): TempoDestination | null {
  return host.state.tempoDestination ?? null;
}

/** Answers the tempoDestination actions: read the recorded destination, or set snapshot/preset/global. */
export function tempoDestinationAction(host: LiveHost, value: unknown): ServerMessage[] {
  if (!isRecord(value) || typeof value.what !== "string") return host.notice("Unknown tempo destination action.");
  if (value.what === "read") return [{ type: "tempoDestination", tempoDestination: tempoDestinationState(host) }];
  if (value.what !== "set") return host.notice("Unknown tempo destination action.");
  if (!isTempoDestination(value.value)) return host.notice("That is not a tempo destination.");
  const destination = value.value;
  host.state.tempoDestination = destination;
  return [{ type: "tempoDestination", tempoDestination: destination }];
}
