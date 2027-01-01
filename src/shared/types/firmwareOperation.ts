// Shared state for one serialized Floor operation. A request acknowledgement is never a confirmed mutation.
// An unknown result means work may have reached the floor and must be read back before another write.

export type DeviceOperationKind =
  | "capability-read"
  | "capture"
  | "migration-step"
  | "version-change"
  | "snapshot-amp"
  | "settings-change"
  | "settings-file"
  | "metronome-change"
  | "place-operation"
  | "aux-operation";

export type DeviceOperationState =
  | "queued"
  | "preparing"
  | "writing"
  | "verifying"
  | "confirmed"
  | "unchanged"
  | "refused"
  | "unknown"
  | "cancelled"
  | "failed";

/** Context identifying what an operation applies to, without carrying arbitrary device commands. */
export interface DeviceOperationTarget {
  captureId?: string;
  kind?: string;
  number?: number;
  presetId?: string;
  settingId?: string;
  connectionId?: string;
  contentIdentity?: string;
  ampId?: string;
  storage?: "store" | "ir-slot";
  targetBlock?: { dsp: number; id: string };
  auditionId?: string;
}

/** A serialized operation as shown to the user. */
export interface DeviceOperation {
  id: number;
  kind: DeviceOperationKind;
  target: DeviceOperationTarget;
  state: DeviceOperationState;
  progress: { done: number; total: number; label?: string };
  resumableCursor?: string;
  detail?: string;
  /** A confirmed read result such as a capability snapshot or capture-store listing. */
  value?: unknown;
}
