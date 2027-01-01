// Worker-side entry for typed firmware operations. It serializes capability, store, settings and metronome requests;
// missing adapters and firmware that reports no support return explicit typed outcomes rather than hanging a page.

import { capabilitiesFromFloorIdentity } from "../../domain/backend/firmware/capabilities";
import type { FirmwareWorkerRequest, FirmwareWorkerResponse } from "../../domain/backend/firmware/workerProtocol";
import { parseFirmwareWorkerRequest } from "../../domain/backend/firmware/workerProtocol";
import type { LiveSessionService } from "../../domain/backend/live";
import type { DeviceOperation, DeviceOperationKind } from "../../shared/types/firmwareOperation";
import type { FirmwareCapabilityState } from "../../shared/types/floorFirmware";
import type { ServerMessage } from "../../shared/protocol/messages";
import type { SettingsChangeOutcome, SettingsReading } from "../../shared/types/floorSettings";
import type { MetronomeOutcome } from "../../shared/types/metronome";
import { CaptureStoreWorkerAdapter } from "../services/floor/CaptureStoreWorkerAdapter";
import { FloorMetronomeService } from "../services/floor/FloorMetronomeService";
import type { FloorMetronomePort } from "../services/floor/FloorMetronomeWorker";
import { FloorSettingsService } from "../services/floor/FloorSettingsService";
import type { FloorSettingsPort, FloorSettingsWorkerResult } from "../services/floor/FloorSettingsWorker";
import { LiveFloorSettingsPort } from "../services/floor/LiveFloorSettingsPort";
import { FirmwareOperationQueue } from "./FirmwareOperationQueue";
import { auxWorkerResponse } from "./FloorAuxWorker";
import { placeWorkerResponse } from "./FloorPlaceWorker";
import {
  permanentCaptureResponse,
  versionStoreResponse,
  type PermanentCaptureSlotPort,
} from "./PermanentCaptureWorker";

/** Gives an operation with no live session its shared worker response. */
function noSessionResponse(id: number): FirmwareWorkerResponse {
  return { id, ok: false, error: { code: "NO_SESSION", message: "No live session is open." } };
}

/** Gives an operation without a matching hardware adapter its honest refusal. */
function unwiredResponse(id: number): FirmwareWorkerResponse {
  return { id, ok: true, result: "refused", detail: "This firmware operation is not wired yet." };
}

/** Builds the unavailable settings reading/outcome for firmware that reports no settings table. */
function unsupportedSettingsResponse(
  request: Extract<FirmwareWorkerRequest, { method: "settings" }>,
  connectionId: string,
  reason = "This firmware has no readable settings table.",
): FirmwareWorkerResponse {
  const reading: SettingsReading = {
    connectionId,
    readAt: new Date().toISOString(),
    groups: [],
    status: "unavailable",
    reason,
  };
  const value =
    request.params.action === "read"
      ? reading
      : ({
          settingId: request.params.settingId ?? "",
          requestedValue: request.params.value,
          status: "refused",
          reading,
          reason,
        } satisfies SettingsChangeOutcome);
  return { id: request.id, ok: true, result: "refused", value, detail: reason };
}

/** Builds the unavailable metronome state for firmware that reports no preset support. */
function unsupportedMetronomeResponse(
  request: Extract<FirmwareWorkerRequest, { method: "metronome" }>,
): FirmwareWorkerResponse {
  const reason = "This Floor does not report preset metronome values.";
  const outcome: MetronomeOutcome = {
    result: "refused",
    state: {
      presetId: request.params.presetId,
      loadContext: request.params.loadContext,
      source: "unsupported",
      beats: null,
      accent: null,
      status: "unavailable",
    },
    reason,
  };
  return { id: request.id, ok: true, result: "refused", value: outcome, detail: reason };
}

/** Maps a worker request family to its UI operation kind. */
function operationKind(request: FirmwareWorkerRequest): DeviceOperationKind {
  if (request.method === "capabilities") return "capability-read";
  if (request.method === "capture-store") return "capture";
  if (request.method === "permanent-capture") return "capture";
  if (request.method === "settings") return "settings-change";
  if (request.method === "metronome") return "metronome-change";
  if (request.method === "place") return "place-operation";
  return "aux-operation";
}

/** Serializes firmware work in the USB worker and translates it to the worker's response envelope. */
export class FirmwareWorkerHost {
  private readonly queue = new FirmwareOperationQueue();
  private readonly settings: FloorSettingsService | null;
  private readonly metronome: FloorMetronomeService | null;
  private slots: PermanentCaptureSlotPort | null = null;
  private nextQueueId = 1;

  constructor(ports: { settings?: FloorSettingsPort; metronome?: FloorMetronomePort } = {}) {
    this.settings = ports.settings ? new FloorSettingsService(ports.settings) : null;
    this.metronome = ports.metronome ? new FloorMetronomeService(ports.metronome) : null;
  }

  /** Attaches the live User IR installer used by permanent captures whose destination is an IR slot. */
  attachSlots(slots: PermanentCaptureSlotPort | null): void {
    this.slots = slots;
  }

  /** Runs one serialized request and returns the verified operation result. */
  async handle(session: LiveSessionService | null, request: FirmwareWorkerRequest): Promise<FirmwareWorkerResponse> {
    let value: unknown;
    // A page can reuse its local request ids after a reload; the shared queue needs its own serialization key.
    const operation = await this.queue.run(
      request.operationId ?? this.nextQueueId++,
      operationKind(request),
      request.target ?? {},
      async () => {
        const response = await this.response(session, request);
        if (!response.ok) return { result: "failed", detail: response.error.message };
        value = response.value;
        return { result: response.result, ...(response.detail === undefined ? {} : { detail: response.detail }) };
      },
    );
    if (operation.state === "failed") {
      return {
        id: request.id,
        ok: false,
        error: { code: "FIRMWARE_ERROR", message: operation.detail ?? "The firmware operation failed." },
      };
    }
    return {
      id: request.id,
      ok: true,
      result: operation.state as "confirmed" | "unchanged" | "refused" | "unknown" | "cancelled",
      ...(value === undefined ? {} : { value }),
      ...(operation.detail === undefined ? {} : { detail: operation.detail }),
    };
  }

  /** Answers a Workbench firmware ask with the renderer's typed messages. */
  async answerAsk(session: LiveSessionService | null, raw: unknown): Promise<ServerMessage[]> {
    return answerFirmwareAsk(session, raw, this);
  }

  /** Routes each firmware family and reads the current connection's capabilities from identify. */
  private async response(
    session: LiveSessionService | null,
    request: FirmwareWorkerRequest,
  ): Promise<FirmwareWorkerResponse> {
    if (request.method === "capture-store") return this.storeResponse(session, request);
    if (request.method === "permanent-capture") {
      if (session === null) return noSessionResponse(request.id);
      return permanentCaptureResponse(request.id, session, this.capabilityState(session), request.params, this.slots);
    }
    if (request.method === "settings") return this.settingsResponse(session, request);
    if (request.method === "metronome") return this.metronomeResponse(session, request);
    if (request.method === "place") return placeWorkerResponse(session, request);
    if (request.method === "parity-aux") return auxWorkerResponse(request.id, session, request.params);
    if (session === null)
      return { id: request.id, ok: false, error: { code: "NO_SESSION", message: "No live session is open." } };
    const state = this.capabilityState(session);
    return { id: request.id, ok: true, result: "confirmed", value: state };
  }

  /** Reads the current connection's capability record from the Floor's identify answer. */
  private capabilityState(session: LiveSessionService) {
    return capabilitiesFromFloorIdentity(session.editor.info(), {
      connectionId: session.syncEpoch,
      floorModel: session.editor.port?.link?.product === 0x424a ? "helix-lt" : "helix-floor",
      capturedAt: new Date().toISOString(),
    });
  }

  /** Runs settings through the injected or live port, with a typed reading for every unsupported table. */
  private async settingsResponse(
    session: LiveSessionService | null,
    request: Extract<FirmwareWorkerRequest, { method: "settings" }>,
  ): Promise<FirmwareWorkerResponse> {
    if (session === null) return noSessionResponse(request.id);
    if (this.settings) return answerSettings(request.id, await runSettings(this.settings, request));
    const state = this.capabilityState(session);
    if (state.status !== "current") return unwiredResponse(request.id);
    if (state.capabilities.settingsTable.state === "valid") {
      return answerSettings(
        request.id,
        await runSettings(new FloorSettingsService(new LiveFloorSettingsPort(session)), request),
      );
    }
    return unsupportedSettingsResponse(request, state.capabilities.connectionId, settingsReason(state));
  }

  /** Runs a guarded metronome request, or reports the missing port/support with its context-bound state. */
  private async metronomeResponse(
    session: LiveSessionService | null,
    request: Extract<FirmwareWorkerRequest, { method: "metronome" }>,
  ): Promise<FirmwareWorkerResponse> {
    if (session === null) return noSessionResponse(request.id);
    if (!this.metronome) {
      const state = this.capabilityState(session);
      if (state.status !== "current" || state.capabilities.metronome) return unwiredResponse(request.id);
      return unsupportedMetronomeResponse(request);
    }
    const result =
      request.params.action === "read"
        ? await this.metronome.refresh(request.params)
        : await this.metronome.change(request.params);
    return {
      id: request.id,
      ok: true,
      result: result.result,
      value: result,
      ...(result.reason === undefined ? {} : { detail: result.reason }),
    };
  }

  /** Routes store state/list reads and verified upload, replace, preview and delete actions. */
  private storeResponse(
    session: LiveSessionService | null,
    request: Extract<FirmwareWorkerRequest, { method: "capture-store" }>,
  ): FirmwareWorkerResponse {
    if (session === null) {
      return { id: request.id, ok: false, error: { code: "NO_SESSION", message: "No live session is open." } };
    }
    const channel = session.editor.librarian;
    if (!channel)
      return { id: request.id, ok: true, result: "refused", detail: "The Floor's librarian channel is unavailable." };
    const adapter = new CaptureStoreWorkerAdapter(channel);
    return this.storeActionResponse(request, adapter, session.syncEpoch, this.capabilityState(session));
  }

  /** Dispatches one store action to the reader or its verified write transaction. */
  private storeActionResponse(
    request: Extract<FirmwareWorkerRequest, { method: "capture-store" }>,
    adapter: CaptureStoreWorkerAdapter,
    connectionId: string,
    state: FirmwareCapabilityState,
  ): FirmwareWorkerResponse {
    const action = request.params.action;
    if (action === "version-list") {
      const list = adapter.versions.list(connectionId);
      return list.ok
        ? { id: request.id, ok: true, result: "confirmed", value: list.value }
        : { id: request.id, ok: true, result: "refused", detail: list.reason };
    }
    if (["version-upload", "version-replace", "full-upload", "full-replace", "version-delete"].includes(action))
      return versionStoreResponse(request.id, adapter, request.params);
    if (["upload", "replace", "preview"].includes(request.params.action)) {
      const write = adapter.upload(request.params);
      return this.writeResponse(request.id, write);
    }
    if (request.params.action === "delete" || request.params.action === "end-preview") {
      if (request.params.number === undefined) {
        return { id: request.id, ok: true, result: "refused", detail: "A deletion needs a number." };
      }
      const write = adapter.delete(request.params.number, request.params.expectedIdentity);
      return this.writeResponse(request.id, write);
    }
    return this.storeReadResponse(request, adapter, connectionId, state);
  }

  /** Answers the bounded read-only store actions, including the version-aware list form. */
  private storeReadResponse(
    request: Extract<FirmwareWorkerRequest, { method: "capture-store" }>,
    adapter: CaptureStoreWorkerAdapter,
    connectionId: string,
    state: FirmwareCapabilityState,
  ): FirmwareWorkerResponse {
    if (request.params.action === "read") {
      if (request.params.number === undefined)
        return { id: request.id, ok: true, result: "refused", detail: "A read needs a number." };
      const read = adapter.read(request.params.number);
      return read.ok
        ? { id: request.id, ok: true, result: "confirmed", value: read.data }
        : { id: request.id, ok: true, result: "refused", detail: read.reason };
    }
    if (request.params.action !== "info" && request.params.action !== "list") {
      return { id: request.id, ok: true, result: "refused", detail: "That capture-store action is not wired yet." };
    }
    const versionAware = state.status === "current" && state.capabilities.captureStore.versionRegion === true;
    const result = request.params.action === "info" ? adapter.info() : adapter.list(connectionId, versionAware);
    return result.ok
      ? { id: request.id, ok: true, result: "confirmed", value: result.value }
      : { id: request.id, ok: true, result: "refused", detail: result.reason };
  }

  /** Converts an adapter write result into the worker's result envelope. */
  private writeResponse(id: number, write: ReturnType<CaptureStoreWorkerAdapter["upload"]>): FirmwareWorkerResponse {
    return {
      id,
      ok: true,
      result: write.ok ? (write.unchanged ? "unchanged" : "confirmed") : write.outcome,
      ...(write.ok ? { value: write.number } : { detail: write.reason }),
    };
  }
}

/** One worker-wide host so its queue serializes every firmware operation for that USB worker. */
export const firmwareWorkerHost = new FirmwareWorkerHost();

/** Answers a Workbench firmware ask with the same operation/capability messages the other pages consume. */
/** Runs one settings request through the coordinator that wraps the read/change/read worker. */
function runSettings(service: FloorSettingsService, request: Extract<FirmwareWorkerRequest, { method: "settings" }>) {
  return request.params.action === "read" ? service.read() : service.change(request.params);
}

/** Maps the settings worker result to the typed worker envelope. */
function answerSettings(id: number, result: FloorSettingsWorkerResult): FirmwareWorkerResponse {
  const value = result.reading && result.outcome ? result.outcome : (result.reading ?? result.outcome);
  return {
    id,
    ok: true,
    result: result.status,
    ...(value === undefined ? {} : { value }),
    ...(result.detail === undefined ? {} : { detail: result.detail }),
  };
}

/** Returns the player-facing reason for a present but unusable settings table. */
function settingsReason(state: Extract<FirmwareCapabilityState, { status: "current" }>): string {
  const table = state.capabilities.settingsTable.state;
  if (table === "newer") return "Update HX Edit Unbound to read this Floor's settings.";
  if (table === "invalid" || table === "unavailable") return "The Floor's settings table could not be read.";
  return "This firmware has no readable settings table.";
}

export async function answerFirmwareAsk(
  session: LiveSessionService | null,
  raw: unknown,
  host: FirmwareWorkerHost = firmwareWorkerHost,
): Promise<ServerMessage[]> {
  const request = parseFirmwareWorkerRequest(raw);
  if (request === null) return [{ type: "notice", text: "The firmware request could not be read." }];
  const response = await host.handle(session, request);
  const operation: DeviceOperation = {
    id: request.id,
    kind: operationKind(request),
    target: request.target ?? {},
    state: response.ok ? response.result : "failed",
    progress: { done: response.ok && response.result === "confirmed" ? 1 : 0, total: 1 },
    ...(response.ok
      ? response.detail === undefined
        ? {}
        : { detail: response.detail }
      : { detail: response.error.message }),
    ...(response.ok && response.value !== undefined ? { value: response.value } : {}),
  };
  const messages: ServerMessage[] = [{ type: "firmwareOperation", operation }];
  appendFirmwareResultMessages(session, request, response, messages);
  return messages;
}

/** Appends the family-specific typed messages after the common operation envelope. */
function appendFirmwareResultMessages(
  session: LiveSessionService | null,
  request: FirmwareWorkerRequest,
  response: FirmwareWorkerResponse,
  messages: ServerMessage[],
): void {
  if (!response.ok) return;
  if (request.method === "capabilities" && response.ok && isCapabilityState(response.value)) {
    messages.push({ type: "firmwareCapabilities", state: response.value });
  }
  if (request.method === "settings" && response.ok) {
    if (request.params.action === "read" && isSettingsReading(response.value))
      messages.push({ type: "floorSettingsReading", reading: response.value });
    if (request.params.action === "change" && isSettingsChangeOutcome(response.value))
      messages.push({ type: "floorSettingsChange", outcome: response.value });
  }
  if (request.method === "metronome" && response.ok && isMetronomeOutcome(response.value)) {
    const outcome = response.value;
    if (outcome.state) messages.push({ type: "metronome", state: outcome.state });
    messages.push({ type: "metronomeChange", outcome });
    if (outcome.result === "confirmed" && session) session.markMetronomeChanged();
  }
}

/** Checks the complete settings-reading envelope before publishing it to the page. */
function isSettingsReading(value: unknown): value is SettingsReading {
  if (!value || typeof value !== "object") return false;
  const record = value as { status?: unknown; groups?: unknown; connectionId?: unknown };
  return typeof record.connectionId === "string" && Array.isArray(record.groups) && typeof record.status === "string";
}

/** Checks the settings-change outcome envelope before publishing it to the page. */
function isSettingsChangeOutcome(value: unknown): value is SettingsChangeOutcome {
  if (!value || typeof value !== "object") return false;
  const record = value as { settingId?: unknown; status?: unknown };
  return typeof record.settingId === "string" && typeof record.status === "string";
}

/** Checks the context-bound metronome outcome envelope before publishing it to the page. */
function isMetronomeOutcome(value: unknown): value is MetronomeOutcome {
  if (!value || typeof value !== "object") return false;
  const record = value as { result?: unknown; state?: unknown };
  return typeof record.result === "string" && (record.state === undefined || typeof record.state === "object");
}

/** Validates the capability-state envelope before sending it to the renderer. */
function isCapabilityState(
  value: unknown,
): value is import("../../shared/types/floorFirmware").FirmwareCapabilityState {
  if (!value || typeof value !== "object") return false;
  const status = (value as { status?: unknown }).status;
  return status === "current" || status === "historical" || status === "unavailable" || status === "malformed";
}
