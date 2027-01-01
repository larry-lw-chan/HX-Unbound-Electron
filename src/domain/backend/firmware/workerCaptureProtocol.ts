// Runtime validation for capture-store and permanent-capture worker intents. Only named, bounded fields cross
// the privileged boundary; a missing identity, target or payload is refused instead of receiving a default.

import type {
  CaptureAddress,
  StoreOpaqueValue,
  CaptureTransferTargetBlock,
  CaptureVersionRef,
  PermanentCaptureRequest,
  PresetContext,
} from "../../../shared/types/floorCapture";
import type { CaptureKind } from "../../../shared/types/floorFirmware";
import { isRecord } from "../catalog/catalogRecord";

type CaptureStoreAction =
  | "info"
  | "list"
  | "read"
  | "upload"
  | "replace"
  | "delete"
  | "preview"
  | "end-preview"
  | "version-list"
  | "number-list"
  | "number-clear"
  | "number-missing"
  | "number-send-missing"
  | "number-change"
  | "number-migrate-legacy"
  | "version-upload"
  | "version-replace"
  | "version-delete"
  | "full-upload"
  | "full-replace";

export interface CaptureStoreWorkerParams {
  action: CaptureStoreAction;
  kind?: CaptureKind;
  number?: number;
  /** The number a number-level change takes the version away from. */
  from?: number;
  /** True when the player confirmed replacing the legacy capture. */
  confirm?: boolean;
  name?: string;
  data?: Uint8Array;
  expectedIdentity?: string;
  ampId?: string;
  layout?: StoreOpaqueValue;
  versionMap?: StoreOpaqueValue;
}

export interface PermanentCaptureWorkerParams {
  request: PermanentCaptureRequest;
  address: CaptureAddress;
  name?: string;
  data?: Uint8Array;
}

const CAPTURE_ACTIONS: readonly CaptureStoreAction[] = [
  "info",
  "list",
  "read",
  "upload",
  "replace",
  "delete",
  "preview",
  "end-preview",
  "version-list",
  "number-list",
  "number-clear",
  "number-missing",
  "number-send-missing",
  "number-change",
  "number-migrate-legacy",
  "version-upload",
  "version-replace",
  "version-delete",
  "full-upload",
  "full-replace",
];
const CAPTURE_KINDS: readonly CaptureKind[] = ["original", "light16", "light14", "pedal", "full"];
const VERSION_ACTIONS: readonly CaptureStoreAction[] = ["version-upload", "version-replace", "version-delete"];
const FULL_ACTIONS: readonly CaptureStoreAction[] = ["full-upload", "full-replace"];
const CAPTURE_KEYS = new Set([
  "action",
  "kind",
  "number",
  "from",
  "confirm",
  "name",
  "data",
  "expectedIdentity",
  "ampId",
  "layout",
  "versionMap",
]);
const PERMANENT_REQUEST_KEYS = new Set([
  "requestId",
  "connectionId",
  "source",
  "capture",
  "mode",
  "chosenAddress",
  "expectedIdentity",
  "targetBlock",
  "presetContext",
  "auditionId",
]);

/** Checks an optional non-empty context string. */
function optionalCaptureText(value: unknown): value is string | undefined {
  return value === undefined || (typeof value === "string" && value.length > 0);
}

/** Checks an optional non-empty opaque store token. */
function optionalStoreToken(value: unknown): value is string | number | undefined {
  return (
    value === undefined ||
    (typeof value === "string" && value.length > 0) ||
    (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 0xffffffff)
  );
}

/** Checks one range-limited capture-store number. */
function validNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 128;
}

/** Checks a value has no keys beyond the explicit allowlist. */
function onlyKeys(value: Record<string, unknown>, allowed: ReadonlySet<string>): boolean {
  return Object.keys(value).every((key) => allowed.has(key));
}

/** Reads a complete capture address or returns null. */
function parseAddress(value: unknown): CaptureAddress | null {
  if (!isRecord(value) || !onlyKeys(value, new Set(["storage", "number"]))) return null;
  if ((value.storage !== "store" && value.storage !== "ir-slot") || !validNumber(value.number)) return null;
  return { storage: value.storage, number: value.number };
}

/** Reads the exact capture/version/content reference carried by a permanent intent. */
function parseVersionRef(value: unknown): CaptureVersionRef | null {
  if (!isRecord(value)) return null;
  if (!onlyKeys(value, new Set(["captureId", "version", "contentIdentity", "ampId"]))) return null;
  if (typeof value.captureId !== "string" || !value.captureId) return null;
  if (!CAPTURE_KINDS.includes(value.version as CaptureKind)) return null;
  if (typeof value.contentIdentity !== "string" || !value.contentIdentity) return null;
  if (!optionalCaptureText(value.ampId)) return null;
  return {
    captureId: value.captureId,
    version: value.version as CaptureKind,
    contentIdentity: value.contentIdentity,
    ...(value.ampId === undefined ? {} : { ampId: value.ampId }),
  };
}

/** Reads the optional block the player selected when saving a tray audition. */
function parseTargetBlock(value: unknown): CaptureTransferTargetBlock | null | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value) || !onlyKeys(value, new Set(["dsp", "id"]))) return null;
  if (typeof value.dsp !== "number" || !Number.isInteger(value.dsp) || value.dsp < 0 || value.dsp > 1) return null;
  if (typeof value.id !== "string" || !value.id) return null;
  return { dsp: value.dsp, id: value.id };
}

/** Reads the optional preset/revision/load context used to invalidate stale tray work. */
function parsePresetContext(value: unknown): PresetContext | null | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value) || !onlyKeys(value, new Set(["presetId", "revision", "loadContext"]))) return null;
  if (
    typeof value.presetId !== "string" ||
    !value.presetId ||
    typeof value.revision !== "string" ||
    !value.revision ||
    typeof value.loadContext !== "string" ||
    !value.loadContext
  )
    return null;
  return { presetId: value.presetId, revision: value.revision, loadContext: value.loadContext };
}

/** Validates the public permanent request, including explicit-replacement safety. */
function parsePermanentRequest(value: unknown): PermanentCaptureRequest | null {
  if (!isRecord(value) || !onlyKeys(value, PERMANENT_REQUEST_KEYS)) return null;
  if (
    typeof value.requestId !== "string" ||
    !value.requestId ||
    typeof value.connectionId !== "string" ||
    !value.connectionId
  )
    return null;
  if (value.source !== "drop" && value.source !== "library" && value.source !== "tone") return null;
  if (value.mode !== "install" && value.mode !== "replace" && value.mode !== "remove") return null;
  const capture = parseVersionRef(value.capture);
  const chosenAddress = value.chosenAddress === undefined ? undefined : parseAddress(value.chosenAddress);
  const targetBlock = parseTargetBlock(value.targetBlock);
  const presetContext = parsePresetContext(value.presetContext);
  if (!capture || chosenAddress === null || targetBlock === null || presetContext === null) return null;
  if (!optionalCaptureText(value.expectedIdentity) || !optionalCaptureText(value.auditionId)) return null;
  if (value.mode === "install" && (chosenAddress !== undefined || value.expectedIdentity !== undefined)) return null;
  if (value.mode !== "install" && (!chosenAddress || typeof value.expectedIdentity !== "string")) return null;
  return {
    requestId: value.requestId,
    connectionId: value.connectionId,
    source: value.source,
    capture,
    mode: value.mode,
    ...(chosenAddress ? { chosenAddress } : {}),
    ...(value.expectedIdentity === undefined ? {} : { expectedIdentity: value.expectedIdentity as string }),
    ...(targetBlock ? { targetBlock } : {}),
    ...(presetContext ? { presetContext } : {}),
    ...(value.auditionId === undefined ? {} : { auditionId: value.auditionId as string }),
  };
}

/** Validates one permanent install/replace/remove intent and its resolved destination. */
export function parsePermanentCaptureParams(value: unknown): PermanentCaptureWorkerParams | null {
  if (!isRecord(value) || !onlyKeys(value, new Set(["request", "address", "name", "data"]))) return null;
  const request = parsePermanentRequest(value.request);
  const address = parseAddress(value.address);
  if (!request || !address) return null;
  if (request.mode === "install" && address.number < 1) return null;
  if (
    request.chosenAddress &&
    (request.chosenAddress.storage !== address.storage || request.chosenAddress.number !== address.number)
  )
    return null;
  if (request.mode === "remove") {
    if (value.name !== undefined || value.data !== undefined) return null;
    return { request, address };
  }
  if (typeof value.name !== "string" || !value.name || !(value.data instanceof Uint8Array) || !value.data.length)
    return null;
  return { request, address, name: value.name, data: value.data };
}

/** Reads the fields shared by every bounded capture-store request. */
function captureBase(value: Record<string, unknown>): CaptureStoreWorkerParams | null {
  if (!optionalCaptureText(value.name) || !optionalCaptureText(value.expectedIdentity)) return null;
  if (!optionalCaptureText(value.ampId) || !optionalStoreToken(value.layout) || !optionalStoreToken(value.versionMap))
    return null;
  if (value.kind !== undefined && !CAPTURE_KINDS.includes(value.kind as CaptureKind)) return null;
  if (value.number !== undefined && !validNumber(value.number)) return null;
  if (value.from !== undefined && !validNumber(value.from)) return null;
  if (value.confirm !== undefined && typeof value.confirm !== "boolean") return null;
  if (value.data !== undefined && !(value.data instanceof Uint8Array)) return null;
  return {
    action: value.action as CaptureStoreAction,
    ...(value.kind === undefined ? {} : { kind: value.kind as CaptureKind }),
    ...(value.number === undefined ? {} : { number: value.number as number }),
    ...(value.from === undefined ? {} : { from: value.from as number }),
    ...(value.confirm === undefined ? {} : { confirm: value.confirm === true }),
    ...(value.name === undefined ? {} : { name: value.name as string }),
    ...(value.data instanceof Uint8Array ? { data: value.data } : {}),
    ...(value.expectedIdentity === undefined ? {} : { expectedIdentity: value.expectedIdentity as string }),
    ...(value.ampId === undefined ? {} : { ampId: value.ampId as string }),
    ...(value.layout === undefined ? {} : { layout: value.layout as StoreOpaqueValue }),
    ...(value.versionMap === undefined ? {} : { versionMap: value.versionMap as StoreOpaqueValue }),
  };
}

/** Validates one explicit version/Full action's required facts and payload shape. */
function validateVersionAction(params: CaptureStoreWorkerParams): boolean {
  if (params.action === "version-list") return true;
  if (params.kind === undefined || params.number === undefined || !params.ampId) return false;
  if (params.action === "version-delete" || params.action === "version-replace" || params.action === "full-replace") {
    if (!params.expectedIdentity) return false;
  }
  if (
    params.action === "version-upload" ||
    params.action === "version-replace" ||
    params.action === "full-upload" ||
    params.action === "full-replace" ||
    params.action === "number-send-missing" ||
    params.action === "number-change" ||
    params.action === "number-migrate-legacy"
  ) {
    if (!params.name || !(params.data instanceof Uint8Array)) return false;
  }
  if (params.action === "version-delete" && (params.name !== undefined || params.data !== undefined)) return false;
  if (FULL_ACTIONS.includes(params.action)) {
    if (params.kind !== "full" || !params.layout || !params.versionMap) return false;
  }
  if (VERSION_ACTIONS.includes(params.action) && params.kind === "full") return false;
  return true;
}

/** Validates a capture-store parameter object and rejects unknown fields. */
export function parseCaptureParams(value: unknown): CaptureStoreWorkerParams | null {
  if (
    !isRecord(value) ||
    !CAPTURE_ACTIONS.includes(value.action as CaptureStoreAction) ||
    !onlyKeys(value, CAPTURE_KEYS)
  )
    return null;
  const params = captureBase(value);
  if (!params) return null;
  if (
    params.action === "version-list" ||
    params.action === "number-list" ||
    params.action === "number-clear" ||
    params.action === "number-missing"
  )
    return params;
  if (
    VERSION_ACTIONS.includes(params.action) ||
    FULL_ACTIONS.includes(params.action) ||
    params.action === "number-send-missing" ||
    params.action === "number-change" ||
    params.action === "number-migrate-legacy"
  ) {
    return validateVersionAction(params) ? params : null;
  }
  if ((params.action === "upload" || params.action === "replace") && !(params.data instanceof Uint8Array)) return null;
  if (params.action === "replace" && params.number === undefined) return null;
  if (
    params.kind === "full" &&
    (params.action === "upload" || params.action === "replace") &&
    (!params.layout || !params.versionMap)
  )
    return null;
  return params;
}
