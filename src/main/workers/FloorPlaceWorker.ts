// Worker-side glue for stored-place operations: builds the editor-backed device port and wraps the
// protocol adapter's outcome in the shared worker response envelope.

import { readFileSync } from "node:fs";

import type { FirmwareWorkerRequest, FirmwareWorkerResponse } from "../../domain/backend/firmware/workerProtocol";
import type { LiveSessionService } from "../../domain/backend/live";
import { FloorPlaceProtocol } from "../services/floor/FloorPlaceProtocol";
import { usbPlaceDevice } from "../services/floor/UsbPlaceDevice";

/** Reads an app-managed preset file; undefined when it cannot be read. */
function readContent(ref: string): Uint8Array | undefined {
  try {
    return readFileSync(ref);
  } catch {
    return undefined;
  }
}

/** Runs one stored-place operation over the connected editor's librarian channel. */
export function placeWorkerResponse(
  session: LiveSessionService | null,
  request: Extract<FirmwareWorkerRequest, { method: "place" }>,
): FirmwareWorkerResponse {
  if (session === null)
    return { id: request.id, ok: false, error: { code: "NO_SESSION", message: "No live session is open." } };
  const outcome = new FloorPlaceProtocol(usbPlaceDevice(session.editor)).handle(request.params, readContent);
  return {
    id: request.id,
    ok: true,
    result: outcome.result,
    ...(outcome.value === undefined ? {} : { value: outcome.value }),
    ...(outcome.detail === undefined ? {} : { detail: outcome.detail }),
  };
}
