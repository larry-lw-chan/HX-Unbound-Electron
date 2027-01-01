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
import type { FirmwareCapabilityState } from "../../../shared/types/floorFirmware";
import type { PresetUsageReport } from "../../../shared/types/floorPresetScan";
import type { FirmwareOperationService } from "./FirmwareOperationService";
import type { PresetDependencyGuard } from "./PresetDependencyGuard";
import type { PresetUsageScanOptions } from "./PresetUsageScan";

export type CaptureStoreCall = { kind: "operation"; operation: DeviceOperation } | { kind: "refused"; reason: string };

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
