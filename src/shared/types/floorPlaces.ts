// Shared DTOs for stored-preset places and the whole-Floor job that reads and writes them.
// These records carry intent and observed content; a write is never reported until the read-back confirms it.

/** One stored preset position on the Floor. */
export interface PlaceRef {
  setlist: number;
  number: number;
}

/** What the Floor reports about a stored preset, used to prove it is unchanged before a write. */
export interface PresetFingerprint {
  length: number;
  saveCount: number;
  contentSum: string;
}

export type PlaceState = "empty" | "valid" | "damaged" | "unreadable";

/** One stored place as read from the Floor. */
export interface PresetPlace extends PlaceRef {
  state: PlaceState;
  name: string;
  fingerprint: PresetFingerprint | null;
  /** A local file reference for the preset's bytes; never the bytes themselves over IPC. */
  contentRef?: string;
}

/** The identity of a loaded/source preset at the moment a dialog or copy was opened. */
export interface PresetIdentity extends PlaceRef {
  name: string;
  fingerprint: PresetFingerprint | null;
}

export interface SetlistInfo {
  index: number;
  name: string;
}

export type PlacesRequest =
  | { what: "read"; setlist: number }
  | { what: "copy"; from: PlaceRef[] }
  | { what: "paste"; from: PlaceRef[]; to: PlaceRef }
  | { what: "insert" | "move"; from: PlaceRef[]; at: PlaceRef; after: boolean }
  | { what: "saveAs"; setlist: number; number: number; name: string; seen: PresetIdentity }
  | { what: "rename"; setlist: number; number: number; name: string; seen: PresetIdentity }
  | { what: "renameSetlist"; setlist: number; name: string }
  | { what: "go"; ticket: string }
  | { what: "cancel" };

/** Answers to the above, all carried by one `places` server message. */
export type PlacesEvent =
  | { what: "names"; setlist: number; names: string[] }
  | { what: "list"; setlist: number; places: PresetPlace[] }
  | { what: "copied"; from: PlaceRef[] }
  | { what: "ask"; ticket: string; title: string; lines: string[]; button: string }
  | { what: "no"; text: string; again?: boolean }
  | { what: "progress"; done: number; of: number }
  | { what: "done"; ok: boolean; text: string };

export type FloorJobKind =
  | "backup"
  | "extractBackup"
  | "restore"
  | "importSetlist"
  | "importBundle"
  | "importPresets"
  | "exportPreset"
  | "exportSetlist"
  | "exportBundle"
  | "move"
  | "captureClear"
  | "captureSend"
  | "migration";

export type FloorJobStatus = "queued" | "running" | "stopping" | "stopped" | "failed" | "done";

/** The one long Floor job the user can see and stop. */
export interface FloorJobView {
  id: string;
  kind: FloorJobKind;
  status: FloorJobStatus;
  done: number;
  of: number;
  label?: string;
  outcome?: string;
  resumable: boolean;
}

/** One step of a restore plan, recorded so an interrupted restore can continue. */
export interface RestoreJournalUnit {
  unit: string;
  expected: string;
  target: string;
  state: "planned" | "confirmed" | "skipped";
  reason?: string;
}

/** Durable restore progress kept in the app data folder. */
export interface RestoreJournal {
  id: string;
  safetyBackupHash: string;
  parts: string[];
  plan: RestoreJournalUnit[];
  status: "planned" | "running" | "stopped" | "failed" | "complete";
  progress: { done: number; of: number };
  startedAt: number;
  updatedAt: number;
}

/** The legacy capture layout before one-number-per-amp. */
export interface LegacyCaptureNumber {
  ampId: string;
  number: number;
  versions: string[];
}
