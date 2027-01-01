// Validate a floor's identify answer into the one capability record used by all feature surfaces.
// The parser is pure: callers own USB/file I/O, and an incomplete answer never becomes a permissive default.

import type {
  CaptureKind,
  CaptureStoreMode,
  FirmwareCapabilities,
  FirmwareCapabilityState,
  FirmwareNamBlock,
  NamBlockSymbol,
  SettingsTableState,
} from "../../../shared/types/floorFirmware";
import { isRecord, type UnknownRecord } from "../catalog/catalogRecord";
import { textKeys } from "../live/liveResources";
import { readSettingsTable, supportsPresetMetronome, type SettingsTableRead } from "./settingsTable";

const CAPTURE_KINDS: readonly CaptureKind[] = ["original", "light16", "light14", "pedal", "full"];
const BLOCK_SYMBOLS: readonly NamBlockSymbol[] = [
  "HD2_AmpNAMLite",
  "HD2_AmpNAMPedal",
  "HD2_AmpNAMLite16",
  "HD2_AmpNAMLite14",
  "HD2_AmpNAMA2Full",
  "HD2_AmpNAMEngine",
];
const SETTINGS_STATES: readonly SettingsTableState[] = [
  "valid",
  "absent",
  "old-known",
  "invalid",
  "newer",
  "unavailable",
];
const STORE_MODES: readonly CaptureStoreMode[] = ["none", "full-only", "all-kinds"];

/** Whether a value is one of the shared capability enum strings. */
function oneOf<T extends string>(value: unknown, values: readonly T[]): value is T {
  return typeof value === "string" && (values as readonly string[]).includes(value);
}

/** Reads the capture-store mode and validates that its kinds agree with the stated shape. */
function readStore(value: unknown): FirmwareCapabilities["captureStore"] | null {
  if (!isRecord(value) || !oneOf(value.mode, STORE_MODES) || !Array.isArray(value.kinds)) return null;
  if (!value.kinds.every((kind) => oneOf(kind, CAPTURE_KINDS))) return null;
  if (value.versionRegion !== undefined && typeof value.versionRegion !== "boolean") return null;
  if (new Set(value.kinds).size !== value.kinds.length) return null;
  const kinds = value.kinds as CaptureKind[];
  if (value.mode === "none" && kinds.length !== 0) return null;
  if (value.mode === "full-only" && (kinds.length !== 1 || kinds[0] !== "full")) return null;
  if (value.mode === "all-kinds" && !kinds.some((kind) => kind !== "full")) return null;
  return { mode: value.mode, kinds, ...(value.versionRegion === true ? { versionRegion: true } : {}) };
}

/** Reads a reported block list, rejecting duplicates and invalid loads. */
function readBlocks(value: unknown): FirmwareNamBlock[] | null {
  if (!Array.isArray(value)) return null;
  const blocks: FirmwareNamBlock[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (!isRecord(item) || !oneOf(item.symbol, BLOCK_SYMBOLS) || typeof item.name !== "string" || !item.name.trim()) {
      return null;
    }
    if (seen.has(item.symbol)) return null;
    seen.add(item.symbol);
    if (item.load !== undefined && (typeof item.load !== "number" || !Number.isFinite(item.load) || item.load < 0)) {
      return null;
    }
    blocks.push({
      symbol: item.symbol,
      name: item.name.trim(),
      ...(item.load === undefined ? {} : { load: item.load }),
    });
  }
  return blocks;
}

/** Reads the settings-table state and optional format marker. */
function readSettings(value: unknown): FirmwareCapabilities["settingsTable"] | null {
  if (!isRecord(value) || !oneOf(value.state, SETTINGS_STATES)) return null;
  if (
    value.format !== undefined &&
    (typeof value.format !== "number" || !Number.isInteger(value.format) || value.format < 0)
  ) {
    return null;
  }
  return { state: value.state, ...(value.format === undefined ? {} : { format: value.format }) };
}

/** Parses an identify answer. Null means no answer; other malformed shapes stay visibly unusable. */
export function parseFirmwareCapabilities(value: unknown): FirmwareCapabilityState {
  if (value === null || value === undefined)
    return { status: "unavailable", reason: "The floor did not identify itself." };
  if (!isRecord(value)) return { status: "malformed", reason: "The floor's capability answer could not be read." };
  const raw: UnknownRecord = value;
  const identity = readIdentity(raw);
  const store = readStore(raw.captureStore);
  const blocks = readBlocks(raw.namBlocks);
  const settingsTable = readSettings(raw.settingsTable);
  if (!identity || !store || !blocks || !settingsTable || typeof raw.metronome !== "boolean") {
    return { status: "malformed", reason: "The floor's capability answer could not be read." };
  }
  return {
    status: "current",
    capabilities: {
      connectionId: identity.connectionId,
      floorModel: identity.model,
      captureStore: store,
      namBlocks: blocks,
      settingsTable,
      metronome: raw.metronome,
      capturedAt: identity.capturedAt,
    },
  };
}

/** Reads the identifying fields before they can enable a current capability state. */
function readIdentity(
  raw: UnknownRecord,
): { model: "helix-floor" | "helix-lt"; connectionId: string; capturedAt: string } | null {
  const model = raw.floorModel;
  const connectionId = raw.connectionId;
  const capturedAt = raw.capturedAt;
  if (model !== "helix-floor" && model !== "helix-lt") return null;
  if (typeof connectionId !== "string" || !connectionId.trim()) return null;
  if (typeof capturedAt !== "string" || !Number.isFinite(Date.parse(capturedAt))) return null;
  return { model, connectionId, capturedAt };
}

/** Marks a previously current snapshot as historical when a new connection starts. */
export function historicalCapabilities(state: FirmwareCapabilityState, replacedAt: string): FirmwareCapabilityState {
  return state.status === "current" ? { status: "historical", capabilities: state.capabilities, replacedAt } : state;
}

interface IdentifyContext {
  connectionId: string;
  floorModel: "helix-floor" | "helix-lt";
  capturedAt: string;
}

const BLOCK_SYMBOLS_BY_ID: Readonly<Record<number, { symbol: FirmwareNamBlock["symbol"]; name: string }>> = {
  380: { symbol: "HD2_AmpNAMLite", name: "NAM A2 Lite" },
  768: { symbol: "HD2_AmpNAMPedal", name: "NAM Pedal" },
  516: { symbol: "HD2_AmpNAMLite16", name: "NAM Lite 16" },
  572: { symbol: "HD2_AmpNAMLite14", name: "NAM Lite 14" },
  383: { symbol: "HD2_AmpNAMA2Full", name: "NAM A2 Full" },
  517: { symbol: "HD2_AmpNAMEngine", name: "NAM Engine" },
};

/** Converts the Floor's real identify reply into the shared capability record. */
export function capabilitiesFromFloorIdentity(value: unknown, context: IdentifyContext): FirmwareCapabilityState {
  const identity = floorIdentity(value);
  if (!identity || identity.fmt !== 1 || !Array.isArray(identity.blocks)) {
    return { status: "malformed", reason: "The floor's identify answer could not be read." };
  }
  const costs = identifyCosts(identity.blocks);
  if (!costs.has(380)) return { status: "malformed", reason: "The floor did not report its NAM A2 Lite block." };
  const namBlocks = [...costs.entries()].flatMap(([id, cost]) => {
    const spec = BLOCK_SYMBOLS_BY_ID[id];
    return spec && cost >= 0 ? [{ ...spec, load: cost / 100 }] : [];
  });
  const captureStore = identifyStore(identity.store);
  if (!captureStore)
    return { status: "malformed", reason: "This editor cannot safely use the Floor's capture store format." };
  const settings = readSettingsTable(identity.set);
  return {
    status: "current",
    capabilities: {
      ...context,
      captureStore,
      namBlocks,
      settingsTable: settingsTableCapability(settings),
      metronome: settings.state === "valid" && supportsPresetMetronome(settings.table),
    },
  };
}

/** Returns the settings table from a raw identify Map or an already text-keyed record. */
export function settingsTableFromFloorIdentity(value: unknown): SettingsTableRead {
  const identity = floorIdentity(value);
  return readSettingsTable(identity?.set);
}

/** Converts an identify Map to text keys while keeping the settings table's bytes intact. */
function floorIdentity(value: unknown): UnknownRecord | null {
  if (!(value instanceof Map)) return isRecord(value) ? value : null;
  const normalized = textKeys(value);
  if (!isRecord(normalized)) return null;
  for (const [key, item] of value) {
    const name = key instanceof Uint8Array ? new TextDecoder().decode(key).split("\0")[0] : String(key);
    if (name === "set" && item instanceof Uint8Array) return { ...normalized, set: item };
  }
  return normalized;
}

/** Maps a parsed table state to the shared capability state without inventing validity. */
function settingsTableCapability(settings: SettingsTableRead): FirmwareCapabilities["settingsTable"] {
  return settings.state === "valid" || settings.state === "newer"
    ? { state: settings.state, format: settings.format }
    : { state: settings.state };
}

/** Reads valid numeric block-cost pairs from an identify answer. */
function identifyCosts(value: readonly unknown[]): Map<number, number> {
  const costs = new Map<number, number>();
  for (const item of value) {
    if (Array.isArray(item) && item.length === 2 && Number.isInteger(item[0]) && Number.isFinite(item[1])) {
      costs.set(item[0] as number, item[1] as number);
    }
  }
  return costs;
}

/** Reads the identify store table only when its format and kinds are usable by this editor. */
function identifyStore(value: unknown): FirmwareCapabilities["captureStore"] | null {
  if (value === undefined) return { mode: "none", kinds: [] };
  if (!isRecord(value) || value.fmt !== 2) return null;
  const rawKinds = value.kinds;
  if (rawKinds !== undefined && !Array.isArray(rawKinds)) return null;
  const kinds = rawKinds === undefined ? ["full"] : [];
  for (const code of rawKinds ?? []) {
    if (code === 1) kinds.push("full");
    if (code === 2) kinds.push("original", "light16", "light14");
    if (code === 3) kinds.push("pedal");
    if (code !== 1 && code !== 2 && code !== 3) return null;
  }
  if (kinds.length === 0) return null;
  return {
    mode: kinds.every((kind) => kind === "full") ? "full-only" : "all-kinds",
    kinds: [...new Set(kinds)] as CaptureKind[],
    ...(value.versions === 1 && kinds.includes("original") ? { versionRegion: true } : {}),
  };
}

export type ParityFeature = "versionStore" | "bridgePort" | "liveLook";

export interface ParitySupport {
  features: Record<ParityFeature, boolean>;
  reasons: Partial<Record<ParityFeature, string>>;
}

/** Capability-gated parity features: a missing firmware answer is a stated reason, never a silent enable. */
export function paritySupport(state: FirmwareCapabilityState): ParitySupport {
  const empty: Record<ParityFeature, boolean> = { versionStore: false, bridgePort: false, liveLook: false };
  if (state.status !== "current") {
    const reason = state.status === "historical" ? "The Floor must be identified again." : state.reason;
    return { features: empty, reasons: { versionStore: reason, bridgePort: reason, liveLook: reason } };
  }
  const capabilities = state.capabilities;
  const versionStore = capabilities.captureStore.versionRegion === true;
  const bridgePort = capabilities.bridgePort === true;
  return {
    features: { versionStore, bridgePort, liveLook: bridgePort && capabilities.liveLook === true },
    reasons: {
      ...(versionStore ? {} : { versionStore: "This firmware has no capture-store version region." }),
      ...(bridgePort ? {} : { bridgePort: "This firmware does not report the editor bridge port." }),
      ...(bridgePort && capabilities.liveLook === true ? {} : { liveLook: "Live look needs the bridge port." }),
    },
  };
}

type AuxFeature = "commandCenter" | "favorites" | "globalEq";

export interface AuxSupport {
  features: Record<AuxFeature, boolean>;
  reasons: Partial<Record<AuxFeature, string>>;
}

/** Command Center, Favorites and Global EQ need a current, identified Floor; an absent answer is a reason. */
export function auxSupport(state: FirmwareCapabilityState): AuxSupport {
  if (state.status !== "current") {
    const reason = state.status === "historical" ? "The Floor must be identified again." : state.reason;
    return {
      features: { commandCenter: false, favorites: false, globalEq: false },
      reasons: { commandCenter: reason, favorites: reason, globalEq: reason },
    };
  }
  return { features: { commandCenter: true, favorites: true, globalEq: true }, reasons: {} };
}
