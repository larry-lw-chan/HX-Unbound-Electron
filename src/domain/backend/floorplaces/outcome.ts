// Shared outcome bookkeeping for whole-Floor jobs: what changed, what was skipped and why.
// Jobs must state partial results instead of reporting "nothing changed" unless nothing was written.

export interface JobOutcome {
  changed: string[];
  skipped: string[];
  failed: { unit: string; reason: string }[];
}

/** Starts an empty outcome. */
export function emptyOutcome(): JobOutcome {
  return { changed: [], skipped: [], failed: [] };
}

/** Records one confirmed unit. */
export function markChanged(outcome: JobOutcome, unit: string): void {
  outcome.changed.push(unit);
}

/** Records one intentionally skipped unit with its reason. */
export function markSkipped(outcome: JobOutcome, unit: string, reason: string): void {
  outcome.skipped.push(`${unit}: ${reason}`);
}

/** Records one failed unit with its reason. */
export function markFailed(outcome: JobOutcome, unit: string, reason: string): void {
  outcome.failed.push({ unit, reason });
}

/** True when the job wrote nothing anywhere. */
export function nothingChanged(outcome: JobOutcome): boolean {
  return outcome.changed.length === 0;
}

/** Builds the one user-readable sentence a job ends with. */
export function describeOutcome(outcome: JobOutcome): string {
  if (nothingChanged(outcome) && outcome.skipped.length === 0 && outcome.failed.length === 0)
    return "Nothing on the Floor changed.";
  const parts: string[] = [];
  if (outcome.changed.length > 0) parts.push(`Changed ${outcome.changed.length}.`);
  else parts.push("Nothing on the Floor changed.");
  if (outcome.skipped.length > 0) parts.push(`Skipped: ${outcome.skipped.join("; ")}`);
  if (outcome.failed.length > 0)
    parts.push(`Not done: ${outcome.failed.map((item) => `${item.unit} (${item.reason})`).join("; ")}`);
  return parts.join(" ");
}
