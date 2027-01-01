// Turns a backup record into the files an extract writes: one preset per stored preset, IRs as WAV files,
// favourites as .fav, settings and user defaults as JSON, and damaged entries as their named hex data.
// The caller supplies the content reader; missing content is reported, never invented.

import type { FloorBackup } from "../../../shared/types/floorFiles";

export interface ExtractEntry {
  /** A relative path inside the new extract folder. */
  path: string;
  bytes: Uint8Array;
}

export interface ExtractResult {
  entries: ExtractEntry[];
  missing: string[];
}

/** Replaces characters that are unsafe in a file name. */
function safe(name: string): string {
  return (name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim() || "untitled").slice(0, 80);
}

/** Reads a content reference, recording it when it is missing. */
function bytesOf(read: (ref: string) => Uint8Array | null, ref: string, missing: string[]): Uint8Array | null {
  const bytes = read(ref);
  if (bytes === null) missing.push(ref);
  return bytes;
}

/** Adds the preset files of one setlist. */
function addSetlistPresets(
  name: string,
  presets: FloorBackup["setlists"][number]["presets"],
  read: (ref: string) => Uint8Array | null,
  missing: string[],
  entries: ExtractEntry[],
): void {
  for (const preset of presets) {
    const bytes = bytesOf(read, preset.contentRef, missing);
    if (bytes === null) continue;
    entries.push({
      path: `${safe(name)}/${String(preset.number + 1).padStart(3, "0")} ${safe(preset.name)}.hlx`,
      bytes,
    });
  }
}

/** Adds the preset files of every setlist. */
function addPresets(
  backup: FloorBackup,
  read: (ref: string) => Uint8Array | null,
  missing: string[],
  entries: ExtractEntry[],
): void {
  for (const setlist of backup.setlists) addSetlistPresets(setlist.name, setlist.presets, read, missing, entries);
}

/** Adds the IR files by slot. */
function addIrs(
  backup: FloorBackup,
  read: (ref: string) => Uint8Array | null,
  missing: string[],
  entries: ExtractEntry[],
): void {
  for (const ir of backup.irs) {
    const bytes = bytesOf(read, ir.contentRef, missing);
    if (bytes === null) continue;
    entries.push({ path: `IRs/${String(ir.slot + 1).padStart(3, "0")} ${safe(ir.name)}.wav`, bytes });
  }
}

/** Adds favourites, settings, user defaults and damaged entries as JSON / text data. */
function addDocuments(backup: FloorBackup, entries: ExtractEntry[]): void {
  const encoder = new TextEncoder();
  for (const favourite of backup.favourites) {
    entries.push({
      path: `Favourites/${safe(favourite.name)}.fav`,
      bytes: encoder.encode(
        JSON.stringify({ data: favourite.block ?? {}, schema: "L6ModelFavorite", version: 1 }, null, 2),
      ),
    });
  }
  entries.push({ path: "settings.json", bytes: encoder.encode(JSON.stringify(backup.settings, null, 2)) });
  entries.push({ path: "user-defaults.json", bytes: encoder.encode(JSON.stringify(backup.userDefaults, null, 2)) });
  for (const damaged of backup.damaged) {
    entries.push({
      path: `damaged/${damaged.setlist}-${damaged.number}-${safe(damaged.name)}.txt`,
      bytes: encoder.encode(damaged.bytesHex),
    });
  }
}

/** Builds the file list of a backup extract; missing content references are collected, not written. */
export function extractEntries(backup: FloorBackup, read: (ref: string) => Uint8Array | null): ExtractResult {
  const entries: ExtractEntry[] = [];
  const missing: string[] = [];
  addPresets(backup, read, missing, entries);
  addIrs(backup, read, missing, entries);
  addDocuments(backup, entries);
  return { entries, missing };
}
