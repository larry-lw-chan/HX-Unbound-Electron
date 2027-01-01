// Whether a whole-Floor backup or restore can take part with the current connection. A missing Floor or a
// stale/unusable capability answer is a stated reason; nothing is offered silently.

import type { FirmwareCapabilityState } from "../../../shared/types/floorFirmware";

export type BackupAvailability = { available: true } | { available: false; reason: string };

/** Decides whether backup/restore actions are available for this connection. */
export function backupAvailability(connected: boolean, state: FirmwareCapabilityState | null): BackupAvailability {
  if (!connected) return { available: false, reason: "The Floor is not connected." };
  if (!state) return { available: false, reason: "The Floor has not been identified yet." };
  if (state.status === "historical") return { available: false, reason: "The Floor must be identified again." };
  if (state.status === "unavailable" || state.status === "malformed") return { available: false, reason: state.reason };
  return { available: true };
}
