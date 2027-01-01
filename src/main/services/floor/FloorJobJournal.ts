// Durable restore journal: the safety backup identity, chosen parts, plan and confirmed units.
// Written atomically so an interrupted restore can continue from the last confirmed unit.

import { promises as fs } from "node:fs";

import type { RestoreJournal } from "../../../shared/types/floorPlaces";
import { writeTextAtomic } from "../AtomicFile";

/** Validates a parsed journal enough to trust its identity and progress fields. */
function isRestoreJournal(value: unknown): value is RestoreJournal {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.safetyBackupHash === "string" &&
    Array.isArray(candidate.parts) &&
    Array.isArray(candidate.plan) &&
    typeof candidate.status === "string"
  );
}

export class FloorJobJournal {
  constructor(private readonly file: string) {}

  /** Reads the journal, or null when there is none yet. A malformed journal is never trusted. */
  async load(): Promise<RestoreJournal | null> {
    try {
      const text = await fs.readFile(this.file, "utf8");
      const parsed: unknown = JSON.parse(text);
      return isRestoreJournal(parsed) ? parsed : null;
    } catch (error) {
      if (error && typeof error === "object" && (error as NodeJS.ErrnoException).code === "ENOENT") return null;
      return null;
    }
  }

  /** Writes the journal atomically. */
  async save(journal: RestoreJournal): Promise<void> {
    await writeTextAtomic(this.file, JSON.stringify(journal, null, 2));
  }

  /** Removes the journal after a completed or abandoned restore. */
  async clear(): Promise<void> {
    await fs.rm(this.file, { force: true });
  }
}
