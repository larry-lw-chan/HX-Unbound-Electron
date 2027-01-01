// The live worker's boot messages: reconcile the unit, then send the session state and the Floor art state.

import type { LiveSessionService } from "../../domain/backend/live";
import type { ServerMessage } from "../../shared/protocol/messages";
import type { LiveFloorService } from "../services/floor/LiveFloorService";
import { requireSession } from "./LiveWorkerRequirements";

/** Returns the page boot messages for the session's current unit state. */
export function liveBootMessagesFor(
  session: LiveSessionService | null,
  floor: LiveFloorService | null,
): ServerMessage[] {
  const live = requireSession(session);
  try {
    live.reconcileFromUnit();
  } catch {
    // Boot can still present the last known state; the banner reports an unreachable unit.
  }
  return [...live.bootMessages(), ...(floor?.messages(true) ?? [])];
}
