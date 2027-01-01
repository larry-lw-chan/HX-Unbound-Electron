// Pure, immutable reducer for the Workbench server snapshot. Host ServerMessage events are validated here and
// produce a new snapshot object only when a recognized message changes a field; prior objects are never mutated.

import type { WorkbenchOptions } from "../../../shared/types/app";
import type { Catalog } from "../../../shared/types/catalog";
import type { FloorLookState } from "../../../shared/types/floor";
import type { LibraryState } from "../../../shared/types/library";
import type { PresetState } from "../../../shared/types/preset";
import type { ToneTrayState } from "../../../shared/types/tone3000";
import type { FloorJobView, PlacesEvent } from "../../../shared/types/floorPlaces";
import type { UpdateCheckResult } from "../../../shared/types/updates";
import type { FileReport, RestorePreviewFile } from "../../../shared/types/floorFiles";
import type { LookState, ToneViewState } from "../../../shared/types/floorLookLive";
import type { CommandCenterView, FavouritesView, GlobalEqState, PresetEnds } from "../../../shared/types/floorAux";
import { traceAppliedState } from "../../../domain/backend/live/liveSyncTrace";

export const SERVER_FIELDS = [
  "catalog",
  "state",
  "dsp",
  "dspCosts",
  "look",
  "floor",
  "library",
  "session",
  "tone",
  "notice",
  "options",
] as const;

export interface ServerSnapshot {
  catalog: Catalog | null;
  state: PresetState | null;
  dsp: Record<string, unknown> | null;
  dspCosts: Record<string, number>;
  look: Record<string, unknown> | null;
  floor: FloorLookState | null;
  library: LibraryState | null;
  session: unknown;
  tone: ToneTrayState | null;
  notice: string;
  options: WorkbenchOptions;
  pins: string[];
  usage: unknown[];
  previews: unknown[];
  visible: boolean;
  toneTray: ToneTrayState | null;
  /** The one long Floor job the user can see, stop and resume. */
  job?: FloorJobView | null;
  /** The latest stored-place operation message (names, ask, done). */
  places?: PlacesEvent | null;
  /** The latest Check for Updates answer. */
  updates?: UpdateCheckResult | null;
  /** The latest Favorites, Command Center and Global EQ views. */
  favourites?: FavouritesView | null;
  commandCenter?: CommandCenterView | null;
  geq?: GlobalEqState | null;
  /** Tempo Select: per snapshot, per preset, one global tempo, or null while unknown. */
  tempoDestination?: "snapshot" | "preset" | "global" | null;
  /** The preset's own ends (impedance, pad, Powercab, DT). */
  ends?: PresetEnds | null;
  /** The latest preset-file job's outcome and what the player should know about its presets. */
  fileReport?: FileReport | null;
  /** The live look the Floor reported: the one look change state the chip reads. */
  liveLook?: LookState | null;
  restorePreview?: RestorePreviewFile | null;
  /** The embedded TONE3000 view: open or closed and the bounds the Workbench page reported. */
  toneView?: ToneViewState | null;
}

/** Returns a fresh empty snapshot with the given visibility flag. */
export function emptySnapshot(visible: boolean): ServerSnapshot {
  return {
    catalog: null,
    state: null,
    dsp: null,
    dspCosts: {},
    look: null,
    floor: null,
    library: null,
    session: null,
    tone: null,
    notice: "",
    options: {},
    pins: [],
    usage: [],
    previews: [],
    visible,
    toneTray: null,
    job: null,
    places: null,
    updates: null,
    favourites: null,
    commandCenter: null,
    geq: null,
    tempoDestination: null,
    ends: null,
    fileReport: null,
    liveLook: null,
    restorePreview: null,
    toneView: null,
  };
}

/** One immutable message update, keyed by the message's `type`. */
type SnapshotUpdater = (snapshot: ServerSnapshot, input: Record<string, unknown>) => ServerSnapshot;

const SNAPSHOT_UPDATERS: Record<string, SnapshotUpdater> = {
  catalog: (snapshot, input) => ({ ...snapshot, catalog: (input.catalog as Catalog | null) ?? null }),
  state: (snapshot, input) => applyStateSnapshot(snapshot, input),
  dsp: (snapshot, input) => ({ ...snapshot, dsp: (input.dsp as Record<string, unknown> | null) ?? null }),
  dspCosts: (snapshot, input) => ({ ...snapshot, dspCosts: numberRecord(input.costs) }),
  look: (snapshot, input) => ({ ...snapshot, look: (input.look as Record<string, unknown> | null) ?? null }),
  floor: (snapshot, input) => ({ ...snapshot, floor: (input.floor as FloorLookState | null) ?? null }),
  library: (snapshot, input) => ({ ...snapshot, library: (input.library as LibraryState | null) ?? null }),
  tone: (snapshot, input) => ({ ...snapshot, tone: (input.tone as ToneTrayState | null) ?? null }),
  options: (snapshot, input) => ({ ...snapshot, options: optionsRecord(input.options) }),
  notice: (snapshot, input) => ({ ...snapshot, notice: String(input.text || "") }),
  pins: (snapshot, input) => ({ ...snapshot, pins: stringList(input.pins) }),
  usage: (snapshot, input) => ({ ...snapshot, usage: array(input.usage) }),
  previews: (snapshot, input) => ({ ...snapshot, previews: array(input.previews) }),
  shown: (snapshot, input) => ({ ...snapshot, visible: input.shown === true }),
  session: (snapshot, input) => reduceSession(snapshot, input),
  job: (snapshot, input) => ({ ...snapshot, job: (input.job as FloorJobView | null) ?? null }),
  places: (snapshot, input) => ({ ...snapshot, places: (input.places as PlacesEvent | null) ?? null }),
  updates: (snapshot, input) => ({
    ...snapshot,
    updates: (input.updates as UpdateCheckResult | null) ?? null,
  }),
  favourites: (snapshot, input) => ({
    ...snapshot,
    favourites: (input.favourites as FavouritesView | null) ?? null,
  }),
  commandCenter: (snapshot, input) => ({
    ...snapshot,
    commandCenter: (input.commandCenter as CommandCenterView | null) ?? null,
  }),
  geq: (snapshot, input) => ({ ...snapshot, geq: (input.geq as GlobalEqState | null) ?? null }),
  ends: (snapshot, input) => ({ ...snapshot, ends: (input.ends as PresetEnds | null) ?? null }),
  fileReport: (snapshot, input) => ({ ...snapshot, fileReport: (input.report as FileReport | null) ?? null }),
  liveLook: (snapshot, input) => ({ ...snapshot, liveLook: (input.look as LookState | null) ?? null }),
  restorePreview: (snapshot, input) => ({
    ...snapshot,
    restorePreview: (input.restore as RestorePreviewFile | null) ?? null,
  }),
  toneView: (snapshot, input) => ({
    ...snapshot,
    toneView: (input.toneView as ToneViewState | null) ?? null,
  }),
  tempoDestination: (snapshot, input) => ({
    ...snapshot,
    tempoDestination: (input.tempoDestination as "snapshot" | "preset" | "global" | null) ?? null,
  }),
};

/** Applies a state snapshot unless its epoch/revision metadata is older than the one already shown. */
function applyStateSnapshot(snapshot: ServerSnapshot, input: Record<string, unknown>): ServerSnapshot {
  const incoming = (input.state as PresetState | null) ?? null;
  const previous = snapshot.state;
  if (incoming && previous && isOlderState(incoming, previous)) return snapshot;
  traceAppliedState(incoming);
  return { ...snapshot, state: incoming };
}

/** Checks whether an incoming state is older than the shown state in the same live-session epoch. */
function isOlderState(incoming: PresetState, previous: PresetState): boolean {
  if (typeof incoming.epoch !== "string" || typeof incoming.revision !== "number") return false;
  if (previous.epoch !== incoming.epoch || typeof previous.revision !== "number") return false;
  return incoming.revision < previous.revision;
}

/** Applies a recognized message; malformed or unknown messages return the same snapshot reference. */
export function reduceServerSnapshot(snapshot: ServerSnapshot, message: unknown): ServerSnapshot {
  if (!message || typeof message !== "object") return snapshot;
  const input = message as Record<string, unknown>;
  const update = SNAPSHOT_UPDATERS[typeof input.type === "string" ? input.type : ""];
  return update ? update(snapshot, input) : snapshot;
}

/** Applies the tone-tray session kinds; every other session kind leaves the snapshot unchanged. */
function reduceSession(snapshot: ServerSnapshot, input: Record<string, unknown>): ServerSnapshot {
  if (input.kind === "tone") return { ...snapshot, toneTray: (input.data as ToneTrayState | null) ?? null };
  if (input.kind === "toneEnded") return { ...snapshot, toneTray: null };
  return snapshot;
}

/** Returns only the string entries of a pins payload. */
function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

/** Returns the payload when it is an array, otherwise an empty list. */
function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** Returns the payload as a numeric map when it is an object, otherwise an empty map. */
function numberRecord(value: unknown): Record<string, number> {
  return value && typeof value === "object" ? (value as Record<string, number>) : {};
}

/** Returns the payload as Workbench options when it is an object, otherwise an empty object. */
function optionsRecord(value: unknown): WorkbenchOptions {
  return value && typeof value === "object" ? (value as WorkbenchOptions) : {};
}

/** The app's boot configuration from /api/boot.js. */
