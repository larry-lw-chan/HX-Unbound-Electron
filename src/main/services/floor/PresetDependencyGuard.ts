// Whole-library dependency guard for capture removal and IR clearing. It scans every stored preset
// through the shared usage scan and turns the answer into the refusal the removal paths send back:
// users are named, and a preset that could not be read blocks the change.

import { captureRemoval, type CaptureRemovalDecision } from "../../../domain/backend/firmware/captureRemoval";
import type { PresetUsageScan, PresetUsageScanOptions } from "./PresetUsageScan";

/** The stored content a removal asks about: a capture number or an IR slot. */
export interface PresetDependencyEntry {
  number: number;
  storage: "store" | "ir-slot";
}

export class PresetDependencyGuard {
  constructor(private readonly scan: PresetUsageScan) {}

  /** Answers for one capture number after checking every stored preset. */
  async capture(number: number, options: PresetUsageScanOptions = {}): Promise<CaptureRemovalDecision> {
    const result = await this.scan.scan(options);
    return captureRemoval({ number, storage: "store" }, [], this.scan.report(result, { captureNumber: number }));
  }

  /** Answers for an IR slot after checking every stored preset for the slot or the IR's hash. */
  async ir(slot: number, hash?: string, options: PresetUsageScanOptions = {}): Promise<CaptureRemovalDecision> {
    const result = await this.scan.scan(options);
    const report = this.scan.report(result, hash === undefined ? { irSlot: slot } : { irSlot: slot, irHash: hash });
    return captureRemoval({ number: slot, storage: "ir-slot" }, [], report);
  }

  /** Answers for a stored capture or IR slot entry, choosing the query by its storage kind. */
  async check(entry: PresetDependencyEntry, options: PresetUsageScanOptions = {}): Promise<CaptureRemovalDecision> {
    return entry.storage === "store" ? this.capture(entry.number, options) : this.ir(entry.number, undefined, options);
  }
}
