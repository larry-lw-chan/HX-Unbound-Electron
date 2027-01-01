// Main capture-store coordinator. It plans storage from the current capability record before it sends any action;
// a renderer may choose a capture, but cannot choose store versus IR-slot storage by itself.

import {
  captureRemoval,
  type CaptureRemovalDecision,
  type KnownCaptureUse,
} from "../../../domain/backend/firmware/captureRemoval";
import { requiredCaptureStorage } from "../../../domain/backend/firmware/capturePlacement";
import type { CaptureStoreWorkerParams } from "../../../domain/backend/firmware/workerProtocol";
import type { DeviceOperation, DeviceOperationTarget } from "../../../shared/types/firmwareOperation";
import type { CaptureKind, FirmwareCapabilityState } from "../../../shared/types/floorFirmware";
import type { PresetUsageReport } from "../../../shared/types/floorPresetScan";
import type { FirmwareOperationService } from "./FirmwareOperationService";
import type { PresetDependencyGuard } from "./PresetDependencyGuard";
import type { PresetUsageScanOptions } from "./PresetUsageScan";

export type CaptureStoreCall = { kind: "operation"; operation: DeviceOperation } | { kind: "refused"; reason: string };

/** The number-level capture-store actions of the one-number layout. */
type AmpNumberAction =
  "number-list" | "number-missing" | "number-clear" | "number-send-missing" | "number-change" | "number-migrate-legacy";

/** One version sent only when the number still lacks it. */
export interface AmpVersionSend {
  number: number;
  kind: CaptureKind;
  ampId: string;
  name: string;
  data: Uint8Array;
}

/** One version moved from its old number to a new one. */
export interface AmpVersionChange extends AmpVersionSend {
  from: number;
}

/** A legacy file-n capture moved into its version place; replacing what is there needs confirm. */
export interface AmpLegacyMigration {
  number: number;
  kind?: CaptureKind;
  ampId: string;
  confirm: boolean;
}

/** What a number-level request carries beyond its action. */
type AmpNumberParams = CaptureStoreWorkerParams & { action: AmpNumberAction };

/** Coordinates capture actions and refuses removal when a known loaded/opened preset uses the entry. */
export class CaptureStoreService {
  constructor(
    private readonly operations?: FirmwareOperationService,
    private readonly guard?: PresetDependencyGuard,
  ) {}

  /** Returns the removal decision for the selected storage kind and number. */
  canRemove(
    entry: { number: number; storage: "store" | "ir-slot" },
    knownUses: readonly KnownCaptureUse[],
    wholeLibrary?: PresetUsageReport,
  ): CaptureRemovalDecision {
    return captureRemoval(entry, knownUses, wholeLibrary);
  }

  /** Runs the whole-library scan before a removal and refuses when any stored preset uses the entry. */
  async checkRemoval(
    entry: { number: number; storage: "store" | "ir-slot" },
    knownUses: readonly KnownCaptureUse[],
    options: PresetUsageScanOptions = {},
  ): Promise<CaptureRemovalDecision> {
    if (!this.guard) return captureRemoval(entry, knownUses);
    const decision = await this.guard.check(entry, options);
    return decision.allowed ? this.canRemove(entry, knownUses) : decision;
  }

  /** Reads the current store list through the same serialized operation path as writes. */
  async list(state: FirmwareCapabilityState): Promise<CaptureStoreCall> {
    const refusal = this.storeRefusal(state);
    if (refusal) return refusal;
    return this.run({ action: "list" }, {});
  }

  /** Sends a supported store action only after the planner agrees that this kind belongs in the store. */
  async capture(state: FirmwareCapabilityState, params: CaptureStoreWorkerParams): Promise<CaptureStoreCall> {
    const refusal = params.kind ? this.kindRefusal(state, params.kind) : this.storeRefusal(state);
    if (refusal) return refusal;
    return this.run(params, params.kind ? { kind: params.kind, number: params.number } : { number: params.number });
  }

  /** Reads the grouped amp view of one number, or the whole version list when no number is given. */
  listNumber(state: FirmwareCapabilityState, number?: number): Promise<CaptureStoreCall> {
    return this.number(state, { action: "number-list", ...(number === undefined ? {} : { number }) });
  }

  /** Lists the version kinds a number still lacks on the Floor. */
  missingAtNumber(state: FirmwareCapabilityState, number: number): Promise<CaptureStoreCall> {
    return this.number(state, { action: "number-missing", number });
  }

  /** Takes every version of one amp number off the Floor. */
  takeOffNumber(state: FirmwareCapabilityState, number: number): Promise<CaptureStoreCall> {
    return this.number(state, { action: "number-clear", number });
  }

  /** Sends one version to a number only when that number still lacks it. */
  sendMissingVersion(state: FirmwareCapabilityState, version: AmpVersionSend): Promise<CaptureStoreCall> {
    return this.number(state, { action: "number-send-missing", ...version });
  }

  /** Moves one version to a new number: upload there first, then take the old number's copy off. */
  changeNumber(state: FirmwareCapabilityState, change: AmpVersionChange): Promise<CaptureStoreCall> {
    return this.number(state, { action: "number-change", ...change });
  }

  /** Brings a legacy file-n capture into its version place; without confirm it is refused. */
  migrateLegacy(state: FirmwareCapabilityState, migration: AmpLegacyMigration): Promise<CaptureStoreCall> {
    const params: AmpNumberParams = { action: "number-migrate-legacy", ...migration };
    return this.number(state, params);
  }

  /** Runs one number-level action only on a Floor that reports the capture version store. */
  private number(state: FirmwareCapabilityState, params: AmpNumberParams): Promise<CaptureStoreCall> {
    const refusal = this.numberRefusal(state);
    if (refusal) return Promise.resolve(refusal);
    return this.run(params, { number: params.number, ...(params.ampId ? { ampId: params.ampId } : {}) });
  }

  /** Refuses number actions on firmware without the version region or without a current reading. */
  private numberRefusal(state: FirmwareCapabilityState): CaptureStoreCall | null {
    const store = this.storeRefusal(state);
    if (store) return store;
    if (state.status === "current" && state.capabilities.captureStore.versionRegion !== true)
      return refused("This firmware keeps one version per number. Update it for the one-number layout.");
    return null;
  }

  /** Calls the coordinated operation service and returns it only; its own read-back decides the outcome. */
  private async run(params: CaptureStoreWorkerParams, target: DeviceOperationTarget): Promise<CaptureStoreCall> {
    if (!this.operations) return { kind: "refused", reason: "The firmware operation service is not available." };
    const operation = await this.operations.capture(params, target);
    return { kind: "operation", operation };
  }

  /** Refuses list/store actions when the current connection has no usable store. */
  private storeRefusal(state: FirmwareCapabilityState): CaptureStoreCall | null {
    if (state.status !== "current")
      return refused(state.status === "historical" ? "The Floor must be identified again." : state.reason);
    if (state.capabilities.captureStore.mode === "none") return refused("This firmware has no capture store.");
    return null;
  }

  /** Applies the one shared storage rule to a capture kind. */
  private kindRefusal(
    state: FirmwareCapabilityState,
    kind: NonNullable<CaptureStoreWorkerParams["kind"]>,
  ): CaptureStoreCall | null {
    const placement = requiredCaptureStorage(state, kind);
    return placement.kind === "store"
      ? (this.storeRefusal(state) ?? null)
      : refused(placement.reason ?? "That capture does not belong in the store.");
  }
}

/** Builds the coordinator's non-operation refusal result. */
function refused(reason: string): CaptureStoreCall {
  return { kind: "refused", reason };
}
