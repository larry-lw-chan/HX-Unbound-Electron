// Clearing User IR slots, blocked while the loaded preset still uses a requested slot or a stored
// preset anywhere on the Floor depends on the slot's number or content hash.

import type { ServerMessage } from "../../shared/protocol/messages";
import { isRecord } from "../../domain/backend/catalog/catalogRecord";
import { PREVIEW_SLOT } from "../../domain/backend/live/liveSlots";
import type { LiveSlotService } from "./LiveSlotService";
import { blockSlots, errorText, wholeSlot } from "./LiveSlotActionSupport";

/** Clears the action. */
export async function clearAction(slots: LiveSlotService, value: unknown): Promise<ServerMessage[]> {
  const list = isRecord(value) && Array.isArray(value.slots) ? value.slots : [];
  return clearSlots(slots, list);
}

/** Clears the requested slots after the loaded-preset and whole-library dependency guards allow it. */
export async function clearSlots(slots: LiveSlotService, requested: unknown[]): Promise<ServerMessage[]> {
  const used = blockSlots(slots.host.state);
  const blocked = requested.find((slot) => typeof slot === "number" && used.has(slot));
  if (blocked !== undefined) {
    return slots.notice(`Slot ${String(blocked)} is used by the loaded preset and cannot be cleared.`);
  }
  if (!slots.synced) slots.sync();
  const refusal = await dependencyRefusal(slots, requested);
  if (refusal) return refusal;
  slots.busy = true;
  try {
    for (const slot of requested) clearOneSlot(slots, slot);
  } catch (error) {
    return slots.failure(errorText(error));
  } finally {
    slots.busy = false;
  }
  slots.sync();
  slots.applyState();
  return [...slots.host.messages(), ...slots.libraryMessages()];
}

/** Refuses to clear a slot that a stored preset uses by number or by the IR's hash. */
async function dependencyRefusal(slots: LiveSlotService, requested: unknown[]): Promise<ServerMessage[] | null> {
  const guard = slots.dependencyGuard;
  if (!guard) return null;
  for (const slot of requested) {
    if (!wholeSlot(slot)) continue;
    const decision = await guard.ir(slot, slots.device.contentOf(slot));
    if (!decision.allowed) return slots.notice(decision.reason ?? `Slot ${slot} cannot be cleared.`);
  }
  return null;
}

/** Clears the one slot. */
function clearOneSlot(slots: LiveSlotService, slot: unknown): void {
  if (!wholeSlot(slot) || !slots.device.occupied(slot)) return;
  if (slot === PREVIEW_SLOT && slots.preview) return;
  slots.device.clearSlot(slot);
}
