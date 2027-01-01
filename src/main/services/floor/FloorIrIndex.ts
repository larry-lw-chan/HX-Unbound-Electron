// Small cache of the IR slots read during a connection: slot, name, content hash and the presets using it.
// Callers re-read the Floor before trusting it for a write.

import type { PresetUsageReport } from "../../../shared/types/floorPresetScan";

export interface IrSlotRecord {
  slot: number;
  name: string;
  hash: string;
  users: string[];
}

export class FloorIrIndex {
  private readonly records = new Map<number, IrSlotRecord>();

  /** Returns the cached IR slot record, if one was read. */
  get(slot: number): IrSlotRecord | undefined {
    return this.records.get(slot);
  }

  /** Stores one read slot. */
  set(record: IrSlotRecord): void {
    this.records.set(record.slot, record);
  }

  /** Drops every cached slot for a new connection. */
  reset(): void {
    this.records.clear();
  }

  /** Builds the refusal shape for a proposed slot clear from its users. */
  guard(slot: number, report: PresetUsageReport): { allowed: boolean; reason?: string } {
    if (!report.complete) return { allowed: false, reason: "The presets that use this IR could not all be read." };
    if (report.users.length === 0) return { allowed: true };
    return {
      allowed: false,
      reason: `Used by ${report.users.join(", ")}. Change those presets before clearing the slot.`,
    };
  }
}
