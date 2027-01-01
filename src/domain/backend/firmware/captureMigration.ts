// Plan moving Lite captures from User IR slots to the Floor store without changing their numbers.
// The planner never writes: every blocked or uncertain row is presented to the player before any migration step.

import type { CaptureMigrationView, MigrationRow } from "../../../shared/types/floorCaptureIdentity";
import type { StoreEntry } from "../../../shared/types/floorCapture";
import type { CaptureKind, FirmwareCapabilityState } from "../../../shared/types/floorFirmware";
import { placeOfVersion } from "./captureVersionPlaces";
import { storePlaceOf } from "./captureStoreProtocol";

interface MigrationCandidate {
  captureId: string;
  version: CaptureKind;
  fromIrSlot: number;
  identity: string;
  ampId?: string;
}

export interface MigrationPlanInput {
  jobId: string;
  state: FirmwareCapabilityState;
  entries: readonly StoreEntry[] | null;
  candidates: readonly MigrationCandidate[];
}

type MigrationBase = Pick<MigrationRow, "captureId" | "version" | "fromIrSlot"> & {
  toStoreNumber?: number;
  rowId?: string;
  ampId?: string;
  sourceIdentity?: string;
};

/** Builds a review-only plan with one row per candidate and no implicit conflict resolution. */
export function planCaptureMigration(input: MigrationPlanInput): CaptureMigrationView {
  const rows = input.candidates.map((candidate) => migrationRow(input, candidate));
  return {
    id: input.jobId,
    connectionId: input.state.status === "current" ? input.state.capabilities.connectionId : "unknown",
    rows,
    running: false,
    canResume: rows.some((row) => row.state === "pending"),
  };
}

/** Classifies a single candidate; a null entry list means the Floor has not given a complete read. */
function migrationRow(input: MigrationPlanInput, candidate: MigrationCandidate): MigrationRow {
  const base = {
    captureId: candidate.captureId,
    version: candidate.version,
    rowId: `${candidate.captureId}:${candidate.version}:${candidate.fromIrSlot}`,
    sourceIdentity: candidate.identity,
    ...(candidate.ampId ? { ampId: candidate.ampId } : {}),
    identity: candidate.identity,
    fromIrSlot: candidate.fromIrSlot,
  };
  const blocked = blockedMigration(base, input, candidate);
  if (blocked) return blocked;
  return plannedMigration(base, input, input.entries as readonly StoreEntry[], candidate);
}

/** Returns a non-writable row for prerequisites that cannot or must not be planned yet. */
function blockedMigration(
  base: MigrationBase,
  input: MigrationPlanInput,
  candidate: MigrationCandidate,
): MigrationRow | null {
  if (candidate.version === "full") return blocked(base, "not-movable", "Full captures are never moved automatically.");
  if (input.state.status !== "current")
    return blocked(base, "not-movable", "The Floor must be identified again before migration.");
  if (input.state.capabilities.captureStore.mode !== "all-kinds")
    return blocked(base, "not-movable", "This firmware does not keep Lite captures in its store.");
  if (input.state.capabilities.captureStore.versionRegion && !candidate.ampId)
    return blocked(base, "requires-read-back", "The capture's amplifier identity must be read again before migration.");
  if (!input.entries)
    return blocked(base, "requires-read-back", "Read the Floor's slots and store again before planning.");
  return null;
}

/** Builds a blocked row from its review classification and player-facing reason. */
function blocked(base: MigrationBase, preflight: MigrationRow["preflight"], detail: string): MigrationRow {
  return { ...base, preflight, state: "blocked", detail };
}

/** Resolves an existing entry, duplicate or free number for a row whose prerequisites are present. */
function plannedMigration(
  base: MigrationBase,
  input: MigrationPlanInput,
  entries: readonly StoreEntry[],
  candidate: MigrationCandidate,
): MigrationRow {
  const existing = entries.find((entry) => entry.number === candidate.fromIrSlot);
  if (existing && isRowMatch(base, existing, candidate.identity)) return alreadyMigrationRow(base, candidate);
  if (existing && !canShareNumber(base, existing, input))
    return blocked(
      { ...base, toStoreNumber: candidate.fromIrSlot },
      "conflict",
      `Number ${candidate.fromIrSlot} holds another capture (${existing.name}).`,
    );
  const duplicate = entries.find(
    (entry) => entry.number !== candidate.fromIrSlot && isRowMatch(base, entry, candidate.identity),
  );
  if (duplicate) return blocked(base, "conflict", `The same capture is already stored at Model ${duplicate.number}.`);
  return pendingMigrationRow(base, candidate);
}

/** Describes a destination that a fresh list already shows with the requested identity. */
function alreadyMigrationRow(base: MigrationBase, candidate: MigrationCandidate): MigrationRow {
  return {
    ...base,
    toStoreNumber: candidate.fromIrSlot,
    targetPlace: storePlaceOf(candidate.version),
    preflight: "already-in-store",
    state: "verified",
    detail: "Already at this number in the store.",
  };
}

/** Describes the clean, review-only move for a free or safely shared destination number. */
function pendingMigrationRow(base: MigrationBase, candidate: MigrationCandidate): MigrationRow {
  return {
    ...base,
    toStoreNumber: candidate.fromIrSlot,
    targetPlace: storePlaceOf(candidate.version),
    preflight: "planned",
    state: "pending",
    detail: `Move to Model ${candidate.fromIrSlot}.`,
  };
}

/** Checks number, version, content and optional amplifier identity against one store row. */
function isRowMatch(row: Pick<MigrationRow, "version" | "ampId">, entry: StoreEntry, identity: string): boolean {
  return (
    (entry.version ?? entry.kind) === row.version &&
    entry.identity === identity &&
    (!row.ampId || entry.ampId === row.ampId) &&
    !entry.damaged
  );
}

/** A version-region number may hold another version only under the same amplifier and never a Full. */
function canShareNumber(base: MigrationBase, entry: StoreEntry, input: MigrationPlanInput): boolean {
  if (input.state.status !== "current") return false;
  if (!input.state.capabilities.captureStore.versionRegion) return false;
  if ((entry.version ?? entry.kind) === "full") return false;
  return !!base.ampId && entry.ampId === base.ampId && (entry.version ?? entry.kind) !== base.version;
}

/** Checks a completed row against a fresh read; a matching number plus identity is the only verified result. */
export function migrationVerified(
  row: MigrationRow,
  entries: readonly StoreEntry[],
  expectedIdentity = row.identity ?? row.sourceIdentity ?? "",
): boolean {
  return entries.some(
    (entry) =>
      entry.number === row.toStoreNumber &&
      entry.identity === expectedIdentity &&
      (entry.version ?? entry.kind) === row.version &&
      (!row.ampId || entry.ampId === row.ampId) &&
      !entry.damaged,
  );
}

/** True when the store list predates the version region: at least one entry carries no place. */
export function legacyCaptureLayout(entries: readonly StoreEntry[]): boolean {
  return entries.some((entry) => entry.place === undefined);
}

/** A pre-one-number capture still held in file n only. */
export interface LegacyAmpCapture {
  number: number;
  version: CaptureKind;
  name: string;
  identity: string;
  ampId?: string;
}

/** One row of the plan that brings legacy captures into the one-number layout. */
interface LegacyAmpMigrationRow extends LegacyAmpCapture {
  place: number;
  state: "planned" | "already" | "blocked";
  /** The content already in the target place: replacing it needs the player's confirmation. */
  replaces?: string;
  detail: string;
}

export interface LegacyAmpMigrationPlan {
  rows: LegacyAmpMigrationRow[];
  /** True when a row waits for the replace confirmation before its move can start. */
  needsConfirm: boolean;
}

/** Lists the captures still in the old layout: file-n entries without a version place. */
export function legacyAmpCaptures(entries: readonly StoreEntry[]): LegacyAmpCapture[] {
  return entries
    .filter((entry) => (entry.place ?? 0) === 0)
    .map((entry) => ({
      number: entry.number,
      version: entry.version ?? entry.kind,
      name: entry.name,
      identity: entry.identity,
      ...(entry.ampId ? { ampId: entry.ampId } : {}),
    }));
}

/** Plans every legacy file-n capture into its version place; unknown content needs the replace confirmation. */
export function planLegacyAmpMigration(
  entries: readonly StoreEntry[],
  options: { confirm?: boolean } = {},
): LegacyAmpMigrationPlan {
  const rows = legacyAmpCaptures(entries).map((capture) =>
    legacyAmpMigrationRow(entries, capture, options.confirm === true),
  );
  return { rows, needsConfirm: rows.some((row) => row.state === "blocked" && row.replaces !== undefined) };
}

/** Classifies one legacy capture: already placed, owned by another amp, or waiting for replace confirmation. */
function legacyAmpMigrationRow(
  entries: readonly StoreEntry[],
  capture: LegacyAmpCapture,
  confirm: boolean,
): LegacyAmpMigrationRow {
  const place = placeOfVersion(capture.version);
  const base = { ...capture, place };
  const occupied = entries.find((entry) => entry.number === capture.number && entry.place === place);
  if (occupied?.identity === capture.identity)
    return { ...base, state: "already", detail: `Already in place ${place} at number ${capture.number}.` };
  const foreign = entries.find(
    (entry) => entry.number === capture.number && entry.ampId && capture.ampId && entry.ampId !== capture.ampId,
  );
  if (foreign) return blockedLegacy(base, `Number ${capture.number} belongs to another amp (${foreign.name}).`);
  if (occupied && !confirm)
    return blockedLegacy(
      base,
      `Place ${place} at number ${capture.number} holds ${occupied.name}; replacing it needs confirmation.`,
      occupied.name,
    );
  if (occupied)
    return {
      ...base,
      state: "planned",
      replaces: occupied.name,
      detail: `Move to number ${capture.number}, place ${place}, replacing ${occupied.name}.`,
    };
  return { ...base, state: "planned", detail: `Move to number ${capture.number}, place ${place}.` };
}

/** Builds a blocked legacy row, optionally recording the content that a confirmation would replace. */
function blockedLegacy(
  base: LegacyAmpCapture & { place: number },
  detail: string,
  replaces?: string,
): LegacyAmpMigrationRow {
  return { ...base, state: "blocked", detail, ...(replaces === undefined ? {} : { replaces }) };
}
