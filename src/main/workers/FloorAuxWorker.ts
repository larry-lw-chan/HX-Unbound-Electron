// Worker answers for the parity-aux request: the Global EQ (settings 190..203) over the session's own
// settings channel; the other aux families still answer with the honest "not wired yet" refusal.

import type { LiveSessionService } from "../../domain/backend/live";
import type { AuxWorkerParams } from "../../domain/backend/firmware/workerAuxProtocol";
import type { FirmwareWorkerResponse } from "../../domain/backend/firmware/workerProtocol";
import { readGeqSettings, writeGeqSetting } from "../services/floor/FloorAuxProtocol";

/** Answers one parity-aux request with the family's Floor handler, or its refusal. */
export function auxWorkerResponse(
  id: number,
  session: LiveSessionService | null,
  params: AuxWorkerParams,
): FirmwareWorkerResponse {
  if (session === null) return { id, ok: false, error: { code: "NO_SESSION", message: "No live session is open." } };
  if (params.family !== "geq")
    return { id, ok: true, result: "refused", detail: "This firmware operation is not wired yet." };
  const channel = session.editor.editor;
  if (!channel) return { id, ok: true, result: "refused", detail: "The Editor settings channel is unavailable." };
  if (params.action === "read") return { id, ok: true, result: "confirmed", value: readGeqSettings(channel) };
  const number = params.number ?? params.id;
  const outcome = writeGeqSetting(channel, number, params.value);
  return outcome.ok
    ? { id, ok: true, result: "confirmed", value: outcome.value }
    : { id, ok: true, result: outcome.outcome, detail: outcome.reason };
}
