// Capture, version and store-entry DTOs shared by the local library, Floor services and renderer.
// These records describe content and confirmed placement; stored locations are not authoritative without a current read.

import type { CaptureKind } from "./floorFirmware";

/** The storage and number a player can choose or that a fresh Floor read confirms. */
export interface CaptureAddress {
  storage: "store" | "ir-slot";
  number: number;
}

/** The exact capture version and bytes a transfer names. */
export interface CaptureVersionRef {
  captureId: string;
  version: CaptureKind;
  contentIdentity: string;
  ampId?: string;
}

export interface PresetContext {
  presetId: string;
  revision: string;
  loadContext: string;
}

export interface CaptureTransferTargetBlock {
  dsp: number;
  id: string;
}

/** A permanent install, replace or remove request. It carries intent, not a low-level device command. */
export interface PermanentCaptureRequest {
  requestId: string;
  connectionId: string;
  source: "drop" | "library" | "tone";
  capture: CaptureVersionRef;
  mode: "install" | "replace" | "remove";
  chosenAddress?: CaptureAddress;
  expectedIdentity?: string;
  targetBlock?: CaptureTransferTargetBlock;
  presetContext?: PresetContext;
  auditionId?: string;
}

export type TransferOutcomeState =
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

/** An opaque value from the current store-info answer; firmware has used both text and numeric tokens. */
export type StoreOpaqueValue = string | number;

/** One operation's result; only a fresh read may produce confirmed or unchanged. */
export interface TransferOutcome {
  operationId: number;
  requestId: string;
  capture: CaptureVersionRef;
  state: TransferOutcomeState;
  address?: CaptureAddress;
  replaced?: CaptureAddress & { identity: string };
  reason?: string;
}

export type CapturePlacement =
  | { kind: "local-only" }
  | { kind: "ir-slot"; number: number }
  | { kind: "store"; number: number }
  | { kind: "stale"; previousNumber: number; previousStorage: "store" | "ir-slot"; reason: string }
  | { kind: "blocked"; reason: string };

/** One capture the current Floor reports in its capture store. */
export interface StoreEntry {
  number: number;
  kind: CaptureKind;
  /** The version name used by version-aware storage; older lists may omit it. */
  version?: CaptureKind;
  name: string;
  identity: string;
  length?: number;
  crc?: number;
  damaged?: boolean;
  /** 0 is the file entry; 1..5 identify a version-region slot. */
  place?: number;
  ampId?: string;
  picture?: string;
  localAssetId?: string;
}

/** A listed version-region entry with its separate amplifier identity and slot. */
export interface StoreVersionEntry extends StoreEntry {
  version: CaptureKind;
  place: number;
  ampId?: string;
}

export interface StoreList {
  connectionId: string;
  entries: readonly StoreEntry[];
  versionRegion?: true;
  complete?: boolean;
}

export interface StoreVersionRegionInfo {
  format: 1;
  mounted: boolean;
  blank: boolean;
  free?: number;
}

/** The current store information. Layout and version-map values are opaque and connection-bound. */
export interface CaptureStoreInfo {
  format: number | null;
  slots: number;
  fileMax: number;
  putMax: number;
  mounted: boolean;
  blank: boolean;
  free: number;
  armed: boolean;
  layout?: StoreOpaqueValue;
  versionMap?: StoreOpaqueValue;
  versionRegion?: StoreVersionRegionInfo;
}

/** The state of one amp number in the library: on the Floor, to send, or one of the refusal/damage states. */
export type AmpNumberState = "onFloor" | "missing" | "toSend" | "madeAgain" | "damaged" | "foreign" | "unsupported";

/** One capture version of an amp number and the version place it occupies. */
export interface AmpNumberVersion {
  version: CaptureKind;
  place: number;
  state: AmpNumberState;
}

/** One amp number: every version of one amplifier identity shares this number. */
export interface AmpNumber {
  ampId?: string;
  number: number;
  versions: AmpNumberVersion[];
  state: AmpNumberState;
}
