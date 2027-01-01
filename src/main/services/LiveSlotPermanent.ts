// Builders for the library's permanent-capture intents and their user-visible messages.
// They turn free-form library selection into the one shared request type without choosing storage here.

import { randomUUID } from "node:crypto";

import type {
  CaptureAddress,
  CaptureVersionRef,
  PermanentCaptureRequest,
  TransferOutcome,
} from "../../shared/types/floorCapture";
import type { ServerMessage } from "../../shared/protocol/messages";
import { ampIdOfIdentity } from "../../domain/backend/firmware/ampNumbers";
import { captureAddressLabel } from "../../domain/backend/firmware/captureTransfer";
import { captureKindForVersionKey } from "./floor/FirmwareBlockService";
import type { LiveSlotService } from "./LiveSlotService";
import { capabilitiesForEditor } from "./floor/FirmwareBlockService";

/** Resolves one library capture version into the exact immutable reference a transfer names. */
export async function captureVersionReference(
  slots: LiveSlotService,
  identity: string,
  key: string,
): Promise<CaptureVersionRef> {
  const payload = await slots.payloads.payloadFor(identity, key === "original" ? undefined : key);
  return {
    captureId: identity,
    version: captureKindForVersionKey(key) ?? "original",
    contentIdentity: payload.contentId,
    ampId: ampIdOfIdentity(identity),
  };
}

/** Builds a request with the owning live connection and a unique operation/request id. */
export function permanentRequest(
  slots: LiveSlotService,
  source: PermanentCaptureRequest["source"],
  capture: CaptureVersionRef,
  mode: PermanentCaptureRequest["mode"] = "install",
  extra: Pick<
    PermanentCaptureRequest,
    "chosenAddress" | "expectedIdentity" | "targetBlock" | "presetContext" | "auditionId"
  > = {},
): PermanentCaptureRequest {
  return {
    requestId: randomUUID(),
    connectionId: slots.host.syncEpoch ?? "live",
    source,
    capture,
    mode,
    ...extra,
  };
}

/** Gives a player-facing terminal sentence without hiding an unknown or local-only state. */
function permanentOutcomeText(outcome: TransferOutcome, name: string, localOnly = false): string {
  if (outcome.state === "confirmed" || outcome.state === "unchanged") {
    if (!outcome.address) return `${name}: the Floor did not confirm a destination.`;
    return `${name} is ${outcome.state === "unchanged" ? "already" : "now"} in ${captureAddressLabel(outcome.address)}.`;
  }
  const reason = outcome.reason ? `: ${outcome.reason}` : "";
  if (outcome.state === "unknown") return `${name} is unresolved; read the Floor again before retrying${reason}.`;
  if (localOnly) return `${name} is kept in the local library only${reason}.`;
  return `${name} was not placed${reason}.`;
}

/** Builds the typed outcome message and the user-facing notice for one terminal outcome. */
export function permanentOutcomeMessages(
  slots: LiveSlotService,
  outcome: TransferOutcome,
  name: string,
  localOnly = false,
  file?: { name: string; drawer: "captures" | "irs" },
): ServerMessage[] {
  return [
    {
      type: "captureTransfer",
      outcome,
      ...(file ? { name: file.name, drawer: file.drawer } : {}),
    },
    ...slots.notice(permanentOutcomeText(outcome, name, localOnly)),
  ];
}

/** Finds a currently listed store entry for one local capture version, without allocating anything. */
export async function storeCaptureLocation(
  slots: LiveSlotService,
  identity: string,
  key: string,
): Promise<{ capture: CaptureVersionRef; address: CaptureAddress; expectedIdentity: string } | null> {
  const adapter = slots.storeAdapter();
  if (!adapter) return null;
  const state = capabilitiesForEditor(slots.host.editor, slots.host.syncEpoch ?? "live");
  if (state.status !== "current" || state.capabilities.captureStore.mode === "none") return null;
  const listed = adapter.list(state.capabilities.connectionId, state.capabilities.captureStore.versionRegion === true);
  if (!listed.ok) return null;
  const reference = await captureVersionReference(slots, identity, key);
  const entry = listed.value.entries.find(
    (item) =>
      !item.damaged &&
      (item.version ?? item.kind) === reference.version &&
      reference.contentIdentity.startsWith(item.identity),
  );
  if (!entry) return null;
  return {
    capture: { ...reference, ...(entry.ampId ? { ampId: entry.ampId } : {}) },
    address: { storage: "store", number: entry.number },
    expectedIdentity: entry.identity,
  };
}
