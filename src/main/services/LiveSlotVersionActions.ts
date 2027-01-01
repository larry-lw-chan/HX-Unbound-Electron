// The Library page's capture-version actions: default, remove, use on a block and remove from the Floor.

import type { ServerMessage } from "../../shared/protocol/messages";
import type { CatalogEntry } from "../../domain/backend/library";
import type { SessionBlock } from "../../domain/backend/session/types";
import type { CaptureKind } from "../../shared/types/floorFirmware";
import type { LiveSlotService } from "./LiveSlotService";
import { blockSlots, captureIdentity, errorText, numberSlots, versionChoice, wholeSlot } from "./LiveSlotActionSupport";
import { clearSlots } from "./LiveSlotClearActions";
import { captureKindForVersionKey } from "./floor/FirmwareBlockService";
import {
  captureVersionReference,
  permanentOutcomeMessages,
  permanentRequest,
  storeCaptureLocation,
} from "./LiveSlotPermanent";

interface VersionTarget {
  identity: string;
  key: string;
  entry: CatalogEntry;
}

const CAPTURE_KINDS: ReadonlySet<string> = new Set(["original", "light16", "light14", "pedal", "full"]);

/** Returns a validated capture kind for a store-row removal. */
function captureKindValue(value: unknown): CaptureKind | null {
  return typeof value === "string" && CAPTURE_KINDS.has(value) ? (value as CaptureKind) : null;
}

/** Refuses a capture removal when any stored preset uses its store number. */
async function captureGuardRefusal(slots: LiveSlotService, number: number): Promise<ServerMessage[]> {
  if (!slots.dependencyGuard) return [];
  const decision = await slots.dependencyGuard.capture(number);
  return decision.allowed ? [] : slots.notice(decision.reason ?? "That capture is in use by a stored preset.");
}

/** Resolves the version. */
function resolveVersion(
  slots: LiveSlotService,
  identityValue: unknown,
  keyValue: unknown,
): VersionTarget | { messages: ServerMessage[] } {
  const identity = captureIdentity(slots, identityValue);
  if (!identity) return { messages: slots.notice("That capture is not in the NAM library.") };
  const key = versionChoice(keyValue);
  if (!key) return { messages: slots.notice("Unknown capture version.") };
  return { identity, key, entry: slots.entry(identity) ?? {} };
}

/** Implements the `versionPlaces` helper in the live slot version actions module. */
function versionPlaces(slots: LiveSlotService, target: VersionTarget): number[] {
  if (target.key === "original") return numberSlots(target.entry.irSlots);
  return slots.payloads.versionSlots(target.identity, target.key, slots.device.content);
}

/** Implements the `versionDefaultAction` helper in the live slot version actions module. */
export function versionDefaultAction(
  slots: LiveSlotService,
  identityValue: unknown,
  keyValue: unknown,
): ServerMessage[] {
  const identity = captureIdentity(slots, identityValue);
  if (!identity) return slots.notice("That capture is not in the NAM library.");
  const key = keyValue === undefined || keyValue === null || keyValue === "" ? "original" : versionChoice(keyValue);
  if (!key) return slots.notice("Unknown capture version.");
  try {
    slots.library.repository.setDefault(identity, key);
  } catch (error) {
    return slots.notice(errorText(error));
  }
  slots.applyState();
  return [...slots.libraryMessages(), ...slots.sessionStatus()];
}

/** Implements the `versionRemoveAction` helper in the live slot version actions module. */
export function versionRemoveAction(
  slots: LiveSlotService,
  identityValue: unknown,
  keyValue: unknown,
): ServerMessage[] {
  const identity = captureIdentity(slots, identityValue);
  if (!identity) return slots.notice("That capture is not in the NAM library.");
  const key = versionChoice(keyValue);
  if (!key || key === "original") return slots.notice("Unknown capture version.");
  try {
    slots.library.repository.removeVersion(identity, key);
  } catch (error) {
    return slots.notice(errorText(error));
  }
  slots.applyState();
  return [...slots.libraryMessages(), ...slots.stateMessage(), ...slots.sessionStatus()];
}

/** Provides the React hook state and behavior for version action. */
export async function useVersionAction(
  slots: LiveSlotService,
  identityValue: unknown,
  keyValue: unknown,
  target?: number,
): Promise<ServerMessage[]> {
  const block = slots.selectedBlock();
  if (!block) return slots.notice("Select a NAM block in the chain first.");
  const resolved = resolveVersion(slots, identityValue, keyValue);
  if ("messages" in resolved) return resolved.messages;
  const kind = captureKindForVersionKey(resolved.key);
  const application = kind ? slots.captureBlock(kind) : null;
  if (!application?.ok) return slots.notice(application?.reason ?? "Unknown capture version.");
  const stored = await storeCaptureLocation(slots, resolved.identity, resolved.key);
  if (stored && application.placement === "store")
    return useStoredVersion(slots, block, resolved, stored.address.number, application.symbol);
  if (application.placement === "store") return installStoreVersion(slots, block, resolved, application.symbol);
  const places = versionPlaces(slots, resolved);
  const place = places.length ? places[0] : (target ?? slots.freeSlots()[0]);
  if (place === undefined) {
    slots.pending = { kind: "version", identity: resolved.identity, key: resolved.key };
    return slots.sessionStatus();
  }
  return installVersion(slots, block, resolved, places, place, application.symbol);
}

/** Uses a version that the current inventory already confirms in the capture store. */
function useStoredVersion(
  slots: LiveSlotService,
  block: SessionBlock,
  target: VersionTarget,
  number: number,
  symbol: string,
): ServerMessage[] {
  const result = slots.putCapture(block, number, symbol);
  slots.applyState();
  return [...result, ...slots.stateMessage(), ...slots.libraryMessages(), ...slots.sessionStatus()];
}

/** Installs one new store version through the coordinator, then puts its confirmed number on the block. */
async function installStoreVersion(
  slots: LiveSlotService,
  block: SessionBlock,
  target: VersionTarget,
  symbol: string,
): Promise<ServerMessage[]> {
  slots.busy = true;
  try {
    const capture = await captureVersionReference(slots, target.identity, target.key);
    const outcome = await slots.permanentCapture(permanentRequest(slots, "library", capture));
    if ((outcome.state === "confirmed" || outcome.state === "unchanged") && outcome.address?.storage === "store") {
      const result = slots.putCapture(block, outcome.address.number, symbol);
      slots.applyState();
      return [
        ...permanentOutcomeMessages(slots, outcome, `“${String(target.entry.name || "Capture")}”`),
        ...result,
        ...slots.stateMessage(),
        ...slots.libraryMessages(),
        ...slots.sessionStatus(),
      ];
    }
    return permanentOutcomeMessages(slots, outcome, `“${String(target.entry.name || "Capture")}”`);
  } catch (error) {
    return slots.notice(`Could not use that version: ${errorText(error)}`);
  } finally {
    slots.busy = false;
  }
}

/** Installs the version. */
async function installVersion(
  slots: LiveSlotService,
  block: SessionBlock,
  target: VersionTarget,
  places: number[],
  place: number,
  symbol: string,
): Promise<ServerMessage[]> {
  let result: ServerMessage[] = [];
  slots.busy = true;
  try {
    if (places.length) {
      result = slots.putCapture(block, place, symbol);
    } else {
      const payload = await slots.payloads.payloadFor(
        target.identity,
        target.key === "original" ? undefined : target.key,
      );
      result = await slots.installPut(place, payload, () => slots.putCapture(block, place, symbol));
    }
  } catch (error) {
    return slots.failure(errorText(error));
  } finally {
    slots.busy = false;
  }
  slots.pending = null;
  slots.sync();
  slots.applyState();
  return [...result, ...slots.stateMessage(), ...slots.libraryMessages(), ...slots.sessionStatus()];
}

/** Implements the `floorRemoveAction` helper in the live slot version actions module. */
export async function floorRemoveAction(
  slots: LiveSlotService,
  identityValue: unknown,
  keyValue: unknown,
): Promise<ServerMessage[]> {
  const resolved = resolveVersion(slots, identityValue, keyValue);
  if ("messages" in resolved) return resolved.messages;
  const stored = await storeCaptureLocation(slots, resolved.identity, resolved.key);
  if (stored) {
    const refusal = await captureGuardRefusal(slots, stored.address.number);
    if (refusal.length > 0) return refusal;
    const outcome = await slots.permanentCapture(
      permanentRequest(slots, "library", stored.capture, "remove", {
        chosenAddress: stored.address,
        expectedIdentity: stored.expectedIdentity,
      }),
    );
    slots.sync();
    slots.applyState();
    return [
      ...permanentOutcomeMessages(slots, outcome, `“${String(resolved.entry.name || "Capture")}”`),
      ...slots.stateMessage(),
      ...slots.libraryMessages(),
      ...slots.sessionStatus(),
    ];
  }
  const places = versionPlaces(slots, resolved);
  if (!places.length) return slots.notice("That version is not on the Floor.");
  const used = blockSlots(slots.host.state);
  if (places.some((slot) => used.has(slot))) return slots.notice("The loaded preset still uses that version.");
  return clearSlots(slots, places);
}

/** Removes one capture-store entry the drawer showed, without requiring a matching local library row. */
export async function storeRemoveAction(
  slots: LiveSlotService,
  value: Record<string, unknown>,
): Promise<ServerMessage[]> {
  const number = value.arg;
  const identity = typeof value.key === "string" ? value.key : "";
  const version = captureKindValue(value.version);
  if (!wholeSlot(number) || !identity || !version)
    return slots.notice("That capture is no longer in the Floor's capture store.");
  const refusal = await captureGuardRefusal(slots, number);
  if (refusal.length > 0) return refusal;
  const ampId = typeof value.ampId === "string" && value.ampId ? value.ampId : undefined;
  const capture = {
    captureId: typeof value.id === "string" && value.id ? value.id : identity,
    version,
    contentIdentity: identity,
    ...(ampId ? { ampId } : {}),
  };
  const outcome = await slots.permanentCapture(
    permanentRequest(slots, "library", capture, "remove", {
      chosenAddress: { storage: "store", number },
      expectedIdentity: identity,
    }),
  );
  slots.sync();
  slots.applyState();
  const name = typeof value.name === "string" && value.name ? value.name : "Capture";
  return [
    ...permanentOutcomeMessages(slots, outcome, `“${name}”`),
    ...slots.stateMessage(),
    ...slots.libraryMessages(),
    ...slots.sessionStatus(),
  ];
}
