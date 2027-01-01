// Number-level capture-store worker answers: the version-aware list and the one-number amp view
// (entries grouped by number, with each version's place and state).

import { buildAmpNumbers } from "../../domain/backend/firmware/ampNumbers";
import { missingAmpVersions } from "../services/floor/AmpNumberService";
import type { CaptureKind } from "../../shared/types/floorFirmware";
import type { FirmwareWorkerRequest, FirmwareWorkerResponse } from "../../domain/backend/firmware/workerProtocol";
import type { CaptureStoreWorkerAdapter } from "../services/floor/CaptureStoreWorkerAdapter";

/** The capture-store actions this worker answers. */
export const NUMBER_ACTIONS: readonly string[] = [
  "version-list",
  "number-list",
  "number-clear",
  "number-missing",
  "number-send-missing",
  "number-change",
  "number-migrate-legacy",
];

/** Answers the number-level read/clear actions: version-list, number-list, number-clear and number-missing. */
export function numberActionResponse(
  request: Extract<FirmwareWorkerRequest, { method: "capture-store" }>,
  adapter: CaptureStoreWorkerAdapter,
  connectionId: string,
): FirmwareWorkerResponse {
  if (request.params.action === "number-clear") return numberClearResponse(request, adapter, connectionId);
  if (request.params.action === "number-missing") return numberMissingResponse(request, adapter, connectionId);
  if (request.params.action === "number-send-missing") return numberSendMissingResponse(request, adapter, connectionId);
  if (request.params.action === "number-change") return numberChangeResponse(request, adapter, connectionId);
  if (request.params.action === "number-migrate-legacy")
    return numberMigrateLegacyResponse(request, adapter, connectionId);
  return numberListResponse(request, adapter, connectionId);
}

/** Clears a whole number: each listed entry is deleted by its identity, stopping at the first refusal. */
function numberClearResponse(
  request: Extract<FirmwareWorkerRequest, { method: "capture-store" }>,
  adapter: CaptureStoreWorkerAdapter,
  connectionId: string,
): FirmwareWorkerResponse {
  const number = request.params.number;
  if (number === undefined) return { id: request.id, ok: true, result: "refused", detail: "A number is needed." };
  const list = adapter.versions.list(connectionId);
  if (!list.ok) return { id: request.id, ok: true, result: "refused", detail: list.reason };
  const entries = list.value.entries.filter((entry) => entry.number === number);
  if (entries.length === 0) return { id: request.id, ok: true, result: "unchanged", value: [] };
  for (const entry of entries) {
    const result = entry.ampId
      ? adapter.versions.delete({
          mode: "delete",
          kind: entry.version ?? entry.kind,
          number,
          ampId: entry.ampId,
          expectedIdentity: entry.identity,
        })
      : adapter.delete(number, entry.identity);
    if (!result.ok) return { id: request.id, ok: true, result: result.outcome, detail: result.reason };
  }
  return { id: request.id, ok: true, result: "confirmed" };
}

/** Answers version-list and number-list: the whole version list, or one number's amp view. */
export function numberListResponse(
  request: Extract<FirmwareWorkerRequest, { method: "capture-store" }>,
  adapter: CaptureStoreWorkerAdapter,
  connectionId: string,
): FirmwareWorkerResponse {
  const list = adapter.versions.list(connectionId);
  if (!list.ok) return { id: request.id, ok: true, result: "refused", detail: list.reason };
  if (request.params.action === "number-list") {
    const entries = list.value.entries.filter((entry) => entry.number === request.params.number);
    return { id: request.id, ok: true, result: "confirmed", value: buildAmpNumbers({ entries })[0] ?? null };
  }
  return { id: request.id, ok: true, result: "confirmed", value: list.value };
}

const ALL_CAPTURE_KINDS: readonly CaptureKind[] = ["original", "light16", "light14", "pedal", "full"];

/** Lists the version kinds the amp at a number still lacks (all five kinds are wanted). */
function numberMissingResponse(
  request: Extract<FirmwareWorkerRequest, { method: "capture-store" }>,
  adapter: CaptureStoreWorkerAdapter,
  connectionId: string,
): FirmwareWorkerResponse {
  const number = request.params.number;
  if (number === undefined) return { id: request.id, ok: true, result: "refused", detail: "A number is needed." };
  const list = adapter.versions.list(connectionId);
  if (!list.ok) return { id: request.id, ok: true, result: "refused", detail: list.reason };
  const amp = buildAmpNumbers({ entries: list.value.entries.filter((entry) => entry.number === number) })[0];
  const missing = amp ? missingAmpVersions(amp, ALL_CAPTURE_KINDS) : [...ALL_CAPTURE_KINDS];
  return { id: request.id, ok: true, result: "confirmed", value: { number, missing } };
}

/** Uploads one version only when the number's amp does not already have that version on the Floor. */
function numberSendMissingResponse(
  request: Extract<FirmwareWorkerRequest, { method: "capture-store" }>,
  adapter: CaptureStoreWorkerAdapter,
  connectionId: string,
): FirmwareWorkerResponse {
  const { number, kind, ampId, name, data } = request.params;
  if (number === undefined || kind === undefined || !ampId || !name || !data)
    return {
      id: request.id,
      ok: true,
      result: "refused",
      detail: "A version's number, kind, amp, name and data are needed.",
    };
  const list = adapter.versions.list(connectionId);
  if (!list.ok) return { id: request.id, ok: true, result: "refused", detail: list.reason };
  const amp = buildAmpNumbers({ entries: list.value.entries.filter((entry) => entry.number === number) })[0];
  if (amp && missingAmpVersions(amp, [kind]).length === 0) return { id: request.id, ok: true, result: "unchanged" };
  const result = adapter.versions.upload({ mode: "upload", kind, number, ampId, name, data });
  return result.ok
    ? { id: request.id, ok: true, result: result.unchanged ? "unchanged" : "confirmed" }
    : { id: request.id, ok: true, result: result.outcome, detail: result.reason };
}

/** Moves one version to a new number: upload it there, then delete its old number's version by identity. */
function numberChangeResponse(
  request: Extract<FirmwareWorkerRequest, { method: "capture-store" }>,
  adapter: CaptureStoreWorkerAdapter,
  connectionId: string,
): FirmwareWorkerResponse {
  const { number, from, kind, ampId, name, data } = request.params;
  if (number === undefined || from === undefined || kind === undefined || !ampId || !name || !data)
    return {
      id: request.id,
      ok: true,
      result: "refused",
      detail: "A change needs from, number, kind, amp, name and data.",
    };
  const uploaded = adapter.versions.upload({ mode: "upload", kind, number, ampId, name, data });
  if (!uploaded.ok) return { id: request.id, ok: true, result: uploaded.outcome, detail: uploaded.reason };
  const list = adapter.versions.list(connectionId);
  if (!list.ok) return { id: request.id, ok: true, result: "refused", detail: list.reason };
  const old = list.value.entries.find(
    (entry) => entry.number === from && (entry.version ?? entry.kind) === kind && entry.ampId === ampId,
  );
  if (!old) return { id: request.id, ok: true, result: "unchanged", value: { number, from } };
  const deleted = adapter.versions.delete({
    mode: "delete",
    kind,
    number: from,
    ampId,
    expectedIdentity: old.identity,
  });
  return deleted.ok
    ? { id: request.id, ok: true, result: "confirmed", value: { number, from } }
    : { id: request.id, ok: true, result: deleted.outcome, detail: deleted.reason };
}

/** Migrates a legacy base-place capture into its version place: read it, upload the version, remove the base. */
function numberMigrateLegacyResponse(
  request: Extract<FirmwareWorkerRequest, { method: "capture-store" }>,
  adapter: CaptureStoreWorkerAdapter,
  connectionId: string,
): FirmwareWorkerResponse {
  const { number, ampId } = request.params;
  if (number === undefined || !ampId)
    return { id: request.id, ok: true, result: "refused", detail: "A number and amplifier are needed." };
  const list = adapter.versions.list(connectionId);
  if (!list.ok) return { id: request.id, ok: true, result: "refused", detail: list.reason };
  const base = list.value.entries.find((entry) => entry.number === number && (entry.place ?? 0) === 0);
  if (!base) return { id: request.id, ok: true, result: "unchanged" };
  if (request.params.confirm !== true)
    return {
      id: request.id,
      ok: true,
      result: "refused",
      detail: "Migrating a legacy capture needs a replace confirmation.",
    };
  const read = adapter.read(number);
  if (!read.ok) return { id: request.id, ok: true, result: "refused", detail: read.reason };
  const uploaded = adapter.versions.upload({
    mode: "upload",
    kind: base.version ?? base.kind,
    number,
    ampId,
    name: base.name,
    data: read.data,
  });
  if (!uploaded.ok) return { id: request.id, ok: true, result: uploaded.outcome, detail: uploaded.reason };
  const removed = adapter.delete(number, base.identity);
  return removed.ok
    ? { id: request.id, ok: true, result: "confirmed" }
    : { id: request.id, ok: true, result: removed.outcome, detail: removed.reason };
}
