// Typed request/response and event maps for the preload-to-main IPC boundary.

import type { Favourite } from "../types/floorAux";
import type { IPC_CHANNELS } from "./channels";
import type { ServerMessage } from "../protocol/messages";
import type { LiveStatus } from "../types/app";
import type { SettingsFileDialogRequest, SettingsFileDialogResult } from "../types/floorSettings";
import type { ToneViewBounds, ToneViewState } from "../types/floorLookLive";

type LibraryChooseKind =
  | "nam"
  | "namFolder"
  | "picture"
  | "export"
  | "open"
  | "backup"
  | "extractBackup"
  | "restoreBackup"
  | "importPreset"
  | "importPresets"
  | "importSetlist"
  | "importBundle"
  | "exportPreset"
  | "exportSetlist"
  | "exportBundle"
  | "exportFavourite"
  | "favExport"
  | "exportFavourites"
  | "importFavourites";
export type DropKind = "captures" | "irs";

export interface LibraryChoice {
  kind: LibraryChooseKind;
  id?: string;
  /** The favourites an export dialog writes. */
  favourites?: Favourite[];
  /** The one favourite a single `.fav` export writes. */
  favourite?: Favourite;
  /** The preset the export dialog was opened for. */
  seen?: { setlist: number; number: number };
}

export interface DropRequest {
  kind: DropKind;
  paths: string[];
  /** Files offered by the page whose desktop path could not be resolved by preload. */
  unresolved?: string[];
}

interface ToneKeyStatus {
  file: string;
  saved: boolean;
}

interface ToneKeyResult {
  ok: boolean;
  error?: string;
}

export type MenuAction =
  | "tuner"
  | "nextPreset"
  | "reloadFloor"
  | "backupCreate"
  | "backupExtract"
  | "backupRestore"
  | "checkUpdates"
  | "commandCenter"
  | "globalEq"
  | "favorites"
  | "importPresetsFile"
  | "importSetlistFile"
  | "importBundleFile"
  | "exportPresetsFile"
  | "exportSetlistFile"
  | "exportBundleFile";

export interface CommandRequest {
  name: string;
  value?: unknown;
}

/** The renderer's request to open, place, inspect or close the embedded TONE3000 view. */
export type ToneViewRequest =
  | { what: "open"; url: string; callback?: string }
  | { what: "bounds"; bounds: ToneViewBounds | null }
  | { what: "state" }
  | { what: "close" };

/** What the main tone view answers: its resulting state and whether the request was accepted. */
export interface ToneViewReply {
  state: ToneViewState;
  ok: boolean;
}

/** The renderer's request to stop the running whole-Floor job or continue a stopped restore. */
export interface FloorJobRequest {
  what: "stop" | "resumeRestore";
}

interface IpcInvokeMap {
  [IPC_CHANNELS.choose]: { request: LibraryChoice; response: ServerMessage[] };
  [IPC_CHANNELS.drop]: { request: DropRequest; response: ServerMessage[] };
  [IPC_CHANNELS.savePreset]: { request: void; response: ServerMessage[] };
  [IPC_CHANNELS.boot]: { request: void; response: ServerMessage[] };
  [IPC_CHANNELS.command]: { request: CommandRequest; response: ServerMessage[] };
  [IPC_CHANNELS.liveStatus]: { request: void; response: LiveStatus };
  [IPC_CHANNELS.keyStatus]: { request: void; response: ToneKeyStatus | null };
  [IPC_CHANNELS.keySave]: { request: string; response: ToneKeyResult };
  [IPC_CHANNELS.keyRemove]: { request: void; response: ToneKeyResult };
  [IPC_CHANNELS.keyClose]: { request: void; response: boolean };
  [IPC_CHANNELS.settingsFiles]: { request: SettingsFileDialogRequest; response: SettingsFileDialogResult };
  [IPC_CHANNELS.floorJob]: { request: FloorJobRequest; response: boolean };
  [IPC_CHANNELS.toneView]: { request: ToneViewRequest; response: ToneViewReply };
}

export type InvokeChannel = keyof IpcInvokeMap;
export type InvokeRequest<C extends InvokeChannel> = IpcInvokeMap[C]["request"];
export type InvokeResponse<C extends InvokeChannel> = IpcInvokeMap[C]["response"];
