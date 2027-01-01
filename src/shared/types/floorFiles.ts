// Shared DTOs for HX Edit compatible files (.hlx/.hls/.hlb/.hxb/.fav) and whole-Floor backup content.
// Preset and IR bytes stay in files; these records carry names, fingerprints and file references only.

import type { PresetFingerprint } from "./floorPlaces";

export type BackupFormat = "hxb";

export interface BackupPreset {
  setlist: number;
  number: number;
  name: string;
  /** The preset bytes as an app-managed file reference. */
  contentRef: string;
  fingerprint?: PresetFingerprint;
}

export interface BackupDamagedPreset {
  setlist: number;
  number: number;
  name: string;
  bytesHex: string;
}

export interface BackupIr {
  slot: number;
  name: string;
  hash: string;
  contentRef: string;
}

export interface BackupSetting {
  identifier: string;
  name: string;
  kind: "number" | "string" | "boolean";
  value: string | number | boolean;
  range?: { min?: number; max?: number; values?: string[] };
}

export interface BackupFavourite {
  number?: number;
  name: string;
  category?: string;
  symbol?: string;
  form?: string;
  block?: Record<string, unknown>;
  floor?: Record<string, unknown>;
}

export interface BackupUserDefault {
  key: { primaryModel: string; composite?: boolean; fxType?: number };
  values: Record<string, number | string | boolean>;
}

/** One `.hxb` backup: every stored preset, IR, named setting, favourite and setlist name. */
export interface FloorBackup {
  format: BackupFormat;
  version: number;
  setlists: { index: number; name: string; presets: BackupPreset[] }[];
  irs: BackupIr[];
  settings: BackupSetting[];
  favourites: BackupFavourite[];
  userDefaults: BackupUserDefault[];
  damaged: BackupDamagedPreset[];
  /** Content identity (hash) used to recognise the same backup after it moves. */
  identity: string;
}

/** A restore preview: the chosen backup's path and the plan units the dialog shows. */
export interface RestorePreviewFile {
  path: string;
  parts: string[];
  units: Array<Record<string, unknown>>;
}

export type BackupRequest =
  | { what: "create"; path?: string }
  | { what: "extract"; path?: string; folder?: string }
  | { what: "preview"; path?: string; parts?: readonly string[] }
  | { what: "restore"; path?: string; parts?: readonly string[] }
  | { what: "restoreContinue" }
  | { what: "filesStop" };

export type FileImportAsk = "loadedSetlist" | "allSetlists";

/** Which setlists a bundle import replaces: only the loaded one, or all. */
type FileImportScope = "loaded" | "all";

/** What an import request carries besides its kind. */
interface PresetFileImport {
  paths: string[];
  /** The loaded setlist only or all setlists (a bundle import). */
  scope?: FileImportScope;
  /** Take the setlist names the file carries. */
  names?: boolean;
  /** Replace from this place (a preset import) instead of the first empty places. */
  to?: { setlist: number; number: number };
}

export type PresetFileRequest =
  | ({ what: "importSetlist" } & PresetFileImport)
  | ({ what: "importBundle" } & PresetFileImport)
  | ({ what: "importPresets" } & PresetFileImport)
  | { what: "exportSetlist"; paths?: string[]; seen?: { setlist: number; number: number } }
  | { what: "exportBundle"; paths?: string[]; seen?: { setlist: number; number: number } }
  | { what: "exportPreset"; paths?: string[]; seen?: { setlist: number; number: number } };

/** The outcome of one preset file job: the notice, and what the player should know per preset. */
export interface FileReport {
  what: PresetFileRequest["what"];
  text: string;
  notes: string[];
  omitted: string[];
}
