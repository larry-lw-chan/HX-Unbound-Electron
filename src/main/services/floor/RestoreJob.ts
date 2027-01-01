// Restore execution over a restore plan: one unit at a time through an injected writer, with a durable
// journal, orderly stop, resume of confirmed units, and a final verification callback. The writer owns the
// per-unit read-compare-write-read-back; this module owns ordering and the honest outcome.

import type { FloorJobView, RestoreJournal } from "../../../shared/types/floorPlaces";
import { journalFor, type RestorePlan, type RestoreUnit } from "../../../domain/backend/floorplaces/restorePlan";
import type { FloorJobJournal } from "./FloorJobJournal";
import type { FloorJobResult, FloorJobRun, FloorJobService } from "./FloorJobService";

export interface RestoreUnitOutcome {
  state: "confirmed" | "unchanged" | "skipped" | "failed";
  reason?: string;
}

export interface RestoreUnitPort {
  /** Writes one unit, after its own expected-before check and read-back. */
  apply(unit: RestoreUnit): Promise<RestoreUnitOutcome>;
  /** Re-reads the Floor after a reconnect before a resumed restore continues. */
  refresh?(): Promise<void>;
  /** Re-reads the Floor after the loop; false means the result does not match the backup. */
  verify?(): Promise<boolean>;
}

export interface RestoreRunOptions {
  jobs: FloorJobService;
  journal: FloorJobJournal;
  plan: RestorePlan;
  /** Identity (content hash) of the safety backup made before any restore write. */
  safetyBackupHash: string;
  port: RestoreUnitPort;
  now?: () => number;
}

/** Records one outcome on its journal entry and returns the job-result status. */
function noteOutcome(entry: RestoreJournal["plan"][number], outcome: RestoreUnitOutcome): boolean {
  if (outcome.state === "confirmed" || outcome.state === "unchanged") {
    entry.state = "confirmed";
    return true;
  }
  entry.state = "planned";
  if (outcome.reason !== undefined) entry.reason = outcome.reason;
  return false;
}

/** Loads the journal for this safety backup, or creates a fresh one. */
async function restoreJournal(options: RestoreRunOptions, clock: () => number): Promise<RestoreJournal> {
  const saved = await options.journal.load();
  if (saved && saved.safetyBackupHash === options.safetyBackupHash) return saved;
  const journal = journalFor(options.plan, options.safetyBackupHash, clock());
  await options.journal.save(journal);
  return journal;
}

/** Verifies the Floor after the loop and records the final journal status. */
async function finishRestore(
  options: RestoreRunOptions,
  journal: RestoreJournal,
  confirmed: number,
  missed: readonly string[],
  clock: () => number,
): Promise<FloorJobResult> {
  const failed = missed.length;
  if (options.port.verify && !(await options.port.verify())) {
    journal.status = "failed";
    await options.journal.save(journal);
    return { status: "failed", outcome: "The Floor does not hold what the backup says.", resumable: true };
  }
  journal.status = "complete";
  journal.updatedAt = clock();
  await options.journal.save(journal);
  return {
    status: "done",
    outcome: `Restored ${confirmed} unit${confirmed === 1 ? "" : "s"}${failed ? `; not restored: ${missed.join(", ")}` : ""}.`,
    resumable: false,
  };
}

/** Walks the plan units in order, stopping between units when the player asks. */
async function runRestoreUnits(
  options: RestoreRunOptions,
  journal: RestoreJournal,
  run: FloorJobRun,
  total: number,
  clock: () => number,
): Promise<FloorJobResult> {
  let confirmed = 0;
  const missed: string[] = [];
  for (const [index, unit] of options.plan.units.entries()) {
    const entry = journal.plan[index];
    if (!entry || entry.state === "confirmed" || entry.state === "skipped") continue;
    if (unit.state !== "write") {
      entry.state = "skipped";
      continue;
    }
    if (run.cancelled()) return stopJournal(options, journal, confirmed, missed, clock);
    const outcome = await options.port.apply(unit);
    if (noteOutcome(entry, outcome)) confirmed += 1;
    else missed.push(unit.name);
    journal.progress.done = confirmed;
    journal.updatedAt = clock();
    await options.journal.save(journal);
    run.progress(confirmed, total, unit.name);
    if (outcome.state === "failed") return stopJournal(options, journal, confirmed, missed, clock);
  }
  return finishRestore(options, journal, confirmed, missed, clock);
}

/** Runs the restore over the plan, resuming confirmed units from the journal when there is one. */
export async function runRestoreJob(options: RestoreRunOptions): Promise<FloorJobView> {
  const clock = options.now ?? Date.now;
  const saved = await options.journal.load();
  const resuming = !!saved && saved.safetyBackupHash === options.safetyBackupHash;
  const journal = resuming ? saved : await restoreJournal(options, clock);
  if (resuming) await options.port.refresh?.();
  const total = options.plan.units.filter((unit) => unit.state === "write").length;
  return options.jobs.run("restore", total, (run) => runRestoreUnits(options, journal, run, total, clock));
}

/** Marks the journal stopped and returns the stopped outcome. */
async function stopJournal(
  options: RestoreRunOptions,
  journal: RestoreJournal,
  confirmed: number,
  missed: readonly string[],
  clock: () => number,
): Promise<{ status: "stopped"; outcome: string; resumable: true }> {
  journal.status = "stopped";
  journal.updatedAt = clock();
  await options.journal.save(journal);
  return {
    status: "stopped",
    outcome: `Stopped after restoring ${confirmed} unit${confirmed === 1 ? "" : "s"}${missed.length ? `; not restored: ${missed.join(", ")}` : ""}.`,
    resumable: true,
  };
}
