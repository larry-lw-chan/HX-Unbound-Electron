// Main-side coordinator for typed firmware operations. It owns the operation ids and progress broadcasts;
// the USB worker still owns protocol ordering and the device session lease.

import type {
  DeviceOperation,
  DeviceOperationKind,
  DeviceOperationTarget,
} from "../../../shared/types/firmwareOperation";
import type { FirmwareCapabilityState } from "../../../shared/types/floorFirmware";
import type { ServerMessage } from "../../../shared/protocol/messages";
import type {
  CaptureStoreWorkerParams,
  FirmwareWorkerRequest,
  FirmwareWorkerResponse,
  MetronomeWorkerParams,
  PlaceWorkerParams,
  PermanentCaptureWorkerParams,
  SettingsWorkerParams,
  AuxWorkerParams,
} from "../../../domain/backend/firmware/workerProtocol";
import { FirmwareOperationQueue } from "../../workers/FirmwareOperationQueue";

/** The transport is deliberately small: the worker implements it, tests can replace it. */
export interface FirmwareOperationTransport {
  send(request: FirmwareWorkerRequest): Promise<FirmwareWorkerResponse>;
}

/** Routes typed requests through one queue and emits shared-renderer messages. */
export class FirmwareOperationService {
  private nextId = 1;
  private readonly queue = new FirmwareOperationQueue();

  constructor(
    private readonly transport: FirmwareOperationTransport,
    private readonly emit: (message: ServerMessage) => void = () => undefined,
  ) {
    this.queue.subscribe((operation) => this.emit({ type: "firmwareOperation", operation }));
  }

  /** Reads the current connection's capability record through the worker. */
  async capabilities(target: DeviceOperationTarget = {}): Promise<DeviceOperation> {
    return this.run("capabilities", target, async (id) => ({ id, method: "capabilities" }));
  }

  /** Sends one capture-store operation; the worker decides the protocol steps, not this coordinator. */
  async capture(params: CaptureStoreWorkerParams, target: DeviceOperationTarget = {}): Promise<DeviceOperation> {
    return this.run("capture-store", target, async (id) => ({ id, method: "capture-store", params }));
  }

  /** Sends one validated permanent capture intent through the same serialized worker path. */
  async permanent(params: PermanentCaptureWorkerParams, target: DeviceOperationTarget = {}): Promise<DeviceOperation> {
    return this.run("permanent-capture", target, async (id) => ({ id, method: "permanent-capture", params }));
  }

  /** Sends one settings read/change operation with its observed value. */
  async settings(params: SettingsWorkerParams, target: DeviceOperationTarget = {}): Promise<DeviceOperation> {
    return this.run("settings", target, async (id) => ({ id, method: "settings", params }));
  }

  /** Sends a context-guarded metronome read/change. */
  async metronome(params: MetronomeWorkerParams, target: DeviceOperationTarget = {}): Promise<DeviceOperation> {
    return this.run("metronome", target, async (id) => ({ id, method: "metronome", params }));
  }

  /** Sends one stored-place read/list/write operation with its expected-before fingerprint. */
  async place(params: PlaceWorkerParams, target: DeviceOperationTarget = {}): Promise<DeviceOperation> {
    return this.run("place", target, async (id) => ({ id, method: "place", params }));
  }

  /** Sends one auxiliary operation: favourites, Command Center, Global EQ, fingerprints or capture numbers. */
  async aux(params: AuxWorkerParams, target: DeviceOperationTarget = {}): Promise<DeviceOperation> {
    return this.run("parity-aux", target, async (id) => ({ id, method: "parity-aux", params }));
  }

  /** Returns the current operation snapshot by id. */
  operation(id: number): DeviceOperation | undefined {
    return this.queue.get(id);
  }

  /** Cancels queued work or asks a running worker operation to stop at its next safe checkpoint. */
  cancel(id: number): boolean {
    return this.queue.cancel(id);
  }

  /** Publishes a new capability reading/capability-state change to the renderer. */
  publishCapabilities(state: FirmwareCapabilityState): void {
    this.emit({ type: "firmwareCapabilities", state });
  }

  /** Assigns an id, queues the request and maps the worker's outcome into a shared operation state. */
  private async run(
    method: FirmwareWorkerRequest["method"],
    target: DeviceOperationTarget,
    build: (id: number) => Promise<FirmwareWorkerRequest>,
  ): Promise<DeviceOperation> {
    const operationId = this.nextId++;
    return this.queue.run(operationId, operationKind(method), target, async (_context) => {
      const response = await this.transport.send(await build(operationId));
      if (!response.ok) return { result: "failed", detail: response.error.message };
      if (method === "capabilities" && isCapabilityState(response.value)) this.publishCapabilities(response.value);
      return {
        result: response.result,
        ...(response.detail === undefined ? {} : { detail: response.detail }),
        ...(response.value === undefined ? {} : { value: response.value }),
      };
    });
  }
}

/** Accepts only a complete capability-state envelope for the renderer message. */
function isCapabilityState(value: unknown): value is FirmwareCapabilityState {
  if (!value || typeof value !== "object") return false;
  const status = (value as { status?: unknown }).status;
  return status === "current" || status === "historical" || status === "unavailable" || status === "malformed";
}

/** Maps a worker request method to the user-visible operation family. */
function operationKind(method: FirmwareWorkerRequest["method"]): DeviceOperationKind {
  if (method === "capabilities") return "capability-read";
  if (method === "capture-store") return "capture";
  if (method === "permanent-capture") return "capture";
  if (method === "settings") return "settings-change";
  if (method === "metronome") return "metronome-change";
  if (method === "place") return "place-operation";
  return "aux-operation";
}
