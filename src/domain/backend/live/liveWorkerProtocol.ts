// The typed request/response boundary between the main-process client and the USB session worker.

import type { ServerMessage } from "../../../shared/protocol/messages";
import { parseFirmwareWorkerRequest, type FirmwareWorkerRequest } from "../firmware/workerProtocol";

export type LiveWorkerMethod =
  | "open"
  | "boot"
  | "ask"
  | "poll"
  | "preset"
  | "import-document"
  | "import-native"
  | "import-nam"
  | "import-capture"
  | "import-ir"
  | "import-picture"
  | "export-native"
  | "export-nam"
  | "library-view"
  | "status"
  | "firmware"
  | "close";

export interface LiveWorkerOpenOptions {
  resources: string;
  rendererRoot: string;
  /** The running app's version, used by the Check for Updates action. */
  applicationVersion?: string;
  backendRoot?: string;
  env?: Record<string, string | undefined>;
  /** Whether the managed snapshot has the `.hlx` metadata set; absent means the caller did not say. */
  hlx?: boolean;
  /** Whether the managed snapshot has a usable Floor art map; absent means the caller did not say. */
  floorArt?: boolean;
}

export interface LiveWorkerOpenResult {
  folders: Record<string, string>;
  boot: ServerMessage[];
}

/** The worker's request to open a URL in the system browser; the main process answers with a reply. */
export interface LiveWorkerOpenUrlRequest {
  id: number;
  method: "open-url";
  url: string;
}

export interface LiveWorkerOpenUrlReply {
  id: number;
  ok: true;
  method: "open-url";
  payload: boolean;
}

/** Messages the worker raises without a request: unit notifications and their resulting state. */
export interface LiveWorkerEvent {
  method: "live-event";
  messages: ServerMessage[];
}

export type LiveWorkerRequest =
  | { id: number; method: "open"; options: LiveWorkerOpenOptions }
  | { id: number; method: "boot" }
  | { id: number; method: "ask"; request: unknown }
  | { id: number; method: "poll" }
  | { id: number; method: "preset" }
  | { id: number; method: "import-document"; document: unknown }
  | { id: number; method: "import-native"; data: Uint8Array; filename: string }
  | { id: number; method: "import-nam"; data: Uint8Array; filename: string }
  | { id: number; method: "import-capture"; data: Uint8Array; filename: string }
  | { id: number; method: "import-ir"; data: Uint8Array; filename: string }
  | { id: number; method: "import-picture"; value: unknown }
  | { id: number; method: "export-native"; suffix?: string }
  | { id: number; method: "export-nam"; identity: string }
  | { id: number; method: "library-view" }
  | { id: number; method: "status" }
  | { id: number; method: "firmware"; request: FirmwareWorkerRequest }
  | { id: number; method: "close" };

export interface LiveWorkerSuccess {
  id: number;
  ok: true;
  method: LiveWorkerMethod;
  payload: unknown;
}

export interface LiveWorkerFailure {
  id: number;
  ok: false;
  method: string;
  error: { code: string; message: string };
}

export type LiveWorkerResponse = LiveWorkerSuccess | LiveWorkerFailure;

/** Checks whether the value is a record. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Implements the `validId` helper in the live worker protocol module. */
function validId(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/** Implements the `envRecord` helper in the live worker protocol module. */
function envRecord(value: unknown): Record<string, string | undefined> | null {
  if (!isRecord(value)) return null;
  const out: Record<string, string | undefined> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item !== "string" && typeof item !== "undefined") return null;
    out[key] = item;
  }
  return out;
}

/** Opens the options. */
function openOptions(value: unknown): LiveWorkerOpenOptions | null {
  if (!isRecord(value) || typeof value.resources !== "string" || typeof value.rendererRoot !== "string") {
    return null;
  }
  if (value.backendRoot !== undefined && typeof value.backendRoot !== "string") return null;
  const env = value.env === undefined ? undefined : envRecord(value.env);
  if (value.env !== undefined && env === null) return null;
  if (value.hlx !== undefined && typeof value.hlx !== "boolean") return null;
  if (value.floorArt !== undefined && typeof value.floorArt !== "boolean") return null;
  return {
    resources: value.resources,
    rendererRoot: value.rendererRoot,
    ...(typeof value.backendRoot === "string" ? { backendRoot: value.backendRoot } : {}),
    ...(env ? { env } : {}),
    ...(typeof value.hlx === "boolean" ? { hlx: value.hlx } : {}),
    ...(typeof value.floorArt === "boolean" ? { floorArt: value.floorArt } : {}),
  };
}

/** Imports the request. */
function importRequest(id: number, value: Record<string, unknown>): LiveWorkerRequest | null {
  if (!(value.data instanceof Uint8Array) || typeof value.filename !== "string") return null;
  const data = value.data;
  const filename = value.filename;
  switch (value.method) {
    case "import-native":
      return { id, method: "import-native", data, filename };
    case "import-nam":
      return { id, method: "import-nam", data, filename };
    case "import-capture":
      return { id, method: "import-capture", data, filename };
    case "import-ir":
      return { id, method: "import-ir", data, filename };
    default:
      return null;
  }
}

/** Parses the live worker request. */
export function parseLiveWorkerRequest(value: unknown): LiveWorkerRequest | null {
  if (!isRecord(value) || !validId(value.id) || typeof value.method !== "string") return null;
  const id = value.id;
  switch (value.method) {
    case "open": {
      const options = openOptions(value.options);
      return options === null ? null : { id, method: "open", options };
    }
    case "ask":
      return { id, method: "ask", request: value.request };
    case "boot":
      return { id, method: "boot" };
    case "poll":
      return { id, method: "poll" };
    case "preset":
      return { id, method: "preset" };
    case "import-document":
      return { id, method: "import-document", document: value.document };
    case "import-native":
    case "import-nam":
    case "import-capture":
    case "import-ir":
      return importRequest(id, value);
    case "import-picture":
      return { id, method: "import-picture", value: value.value };
    case "export-native": {
      if (value.suffix !== undefined && typeof value.suffix !== "string") return null;
      return { id, method: "export-native", ...(typeof value.suffix === "string" ? { suffix: value.suffix } : {}) };
    }
    case "export-nam": {
      if (typeof value.identity !== "string") return null;
      return { id, method: "export-nam", identity: value.identity };
    }
    case "library-view":
      return { id, method: "library-view" };
    case "status":
      return { id, method: "status" };
    case "firmware": {
      const request = parseFirmwareWorkerRequest(value.request);
      return request === null ? null : { id, method: "firmware", request };
    }
    case "close":
      return { id, method: "close" };
    default:
      return null;
  }
}

/** Parses an unsolicited worker event; malformed events are ignored. */
export function parseLiveWorkerEvent(value: unknown): LiveWorkerEvent | null {
  if (!isRecord(value) || "id" in value || value.method !== "live-event" || !Array.isArray(value.messages)) return null;
  if (!value.messages.every((message) => isRecord(message) && typeof message.type === "string")) return null;
  return { method: "live-event", messages: value.messages as ServerMessage[] };
}

/** Parses the live worker open URL request. */
export function parseLiveWorkerOpenUrlRequest(value: unknown): LiveWorkerOpenUrlRequest | null {
  if (!isRecord(value) || !validId(value.id) || value.method !== "open-url") return null;
  if (typeof value.url !== "string" || !value.url) return null;
  return { id: value.id, method: "open-url", url: value.url };
}

/** Implements the `liveWorkerOpenUrlReply` helper in the live worker protocol module. */
export function liveWorkerOpenUrlReply(id: number, opened: boolean): LiveWorkerOpenUrlReply {
  return { id, ok: true, method: "open-url", payload: opened };
}

/** Parses the live worker open URL reply. */
export function parseLiveWorkerOpenUrlReply(value: unknown): LiveWorkerOpenUrlReply | null {
  if (!isRecord(value) || !validId(value.id) || value.method !== "open-url") return null;
  if (value.ok !== true || typeof value.payload !== "boolean") return null;
  return { id: value.id, ok: true, method: "open-url", payload: value.payload };
}

/** Implements the `liveWorkerSuccess` helper in the live worker protocol module. */
export function liveWorkerSuccess(id: number, method: LiveWorkerMethod, payload: unknown): LiveWorkerSuccess {
  return { id, ok: true, method, payload };
}

/** Implements the `liveWorkerFailure` helper in the live worker protocol module. */
export function liveWorkerFailure(id: number, method: string, code: string, message: string): LiveWorkerFailure {
  return { id, ok: false, method, error: { code, message } };
}

/** Checks whether the value is a live worker response. */
export function isLiveWorkerResponse(value: unknown): value is LiveWorkerResponse {
  if (!isRecord(value) || !validId(value.id) || typeof value.ok !== "boolean") return false;
  if (typeof value.method !== "string") return false;
  if (!value.ok) {
    return isRecord(value.error) && typeof value.error.code === "string" && typeof value.error.message === "string";
  }
  return "payload" in value;
}
