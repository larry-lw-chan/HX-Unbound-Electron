// The live preset file service's shared types and file-reading helpers: the port a test Floor can
// stand in for, the report message and reading one chosen .hlx/.hls/.hlb file into its entries.

import fsp from "node:fs/promises";
import path from "node:path";

import type { ServerMessage } from "../../../shared/protocol/messages";
import type { FileReport, PresetFileRequest } from "../../../shared/types/floorFiles";
import type { PlaceRef } from "../../../shared/types/floorPlaces";
import { isOtherDevice, translateOtherDevice } from "../../../domain/backend/floorfiles/otherDevices";
import {
  readBundlePayload,
  readHlxDocument,
  readSetlistPayload,
  type FilePreset,
  type FileSetlist,
} from "../../../domain/backend/floorfiles/presetFiles";
import type { NativeContainerPort } from "../../../domain/backend/session/types";
import type { FloorJobResult, FloorJobRun, FloorJobService } from "./FloorJobService";

/** One stored place as the file service needs it. */
export interface PresetFilePlace {
  state: "empty" | "valid" | "damaged" | "unreadable";
  name: string;
}

/** The Floor-side work a preset file job needs; tests use an in-memory Floor. */
export interface PresetFilePort {
  setlistNames(): Promise<string[]>;
  readPlace(place: PlaceRef): Promise<PresetFilePlace>;
  readPreset(place: PlaceRef): Promise<Uint8Array | null>;
  writePlace(place: PlaceRef, name: string, blob: Uint8Array): Promise<boolean>;
  renameSetlist(index: number, name: string): Promise<boolean>;
  loaded(): { setlist: number; number: number; name: string } | null;
  editBuffer(): Uint8Array;
  /** The tone of a stored blob and the blob of a tone, through the existing .hlx conversion. */
  toneOf(blob: Uint8Array, name: string): Record<string, unknown>;
  blobOf(preset: FilePreset): Promise<Uint8Array>;
}

export interface PresetFileServiceOptions {
  port: PresetFilePort;
  containers: NativeContainerPort;
  jobs: FloorJobService;
}

/** The setlist places a setlist file holds. */
export const PLACES = 128;

/** The device numbers whose files read as the Floor's. */
export const FLOOR_FAMILY = new Set([0x210001, 2162690, 2162692, 2162944]);

/** One outcome report as the page's fileReport message. */
export function report(what: PresetFileRequest["what"], text: string, notes: string[] = []): ServerMessage[] {
  const value: FileReport = { what, text, notes, omitted: [] };
  return [{ type: "fileReport", report: value }];
}

/** Reads one .hlx file's bytes as a Floor preset, or says why it is left out. */
export function readPresetFile(name: string, data: Uint8Array): { preset: FilePreset; note?: string } | string {
  let preset: FilePreset;
  try {
    preset = readHlxDocument(data);
  } catch (error) {
    return `${name}: ${(error as Error).message}`;
  }
  if (isOtherDevice(preset.device)) {
    try {
      const { tone, note } = translateOtherDevice(preset.tone, preset.device);
      return { preset: { ...preset, tone }, note: `“${preset.name}”: ${note}` };
    } catch (error) {
      return `${name}: ${(error as Error).message}.`;
    }
  }
  if (!FLOOR_FAMILY.has(preset.device))
    return `${name}: it is a preset of a device this program does not know (${preset.device}), not a Helix Floor.`;
  return { preset };
}

/** The decoded payload of one chosen Helix container file. */
async function containerPayload(containers: NativeContainerPort, file: string): Promise<unknown> {
  const data = await fsp.readFile(file);
  const container = await containers.read(data, path.basename(file));
  if (!container) throw new Error("The file holds no setlist.");
  return container.payload;
}

/** Reads a chosen .hls setlist file into its 128 places and name. */
export async function readHlsFile(containers: NativeContainerPort, file: string): Promise<FileSetlist> {
  return readSetlistPayload(await containerPayload(containers, file));
}

/** Reads a chosen .hlb bundle file into its setlists. */
export async function readHlbFile(containers: NativeContainerPort, file: string): Promise<FileSetlist[]> {
  return readBundlePayload(await containerPayload(containers, file));
}

/** The messages the service's refusals are said with. */
export const NO_LOADED = "No preset is loaded, so there is nothing to export.";
export const NO_TARGET = "Choose a file to export to.";
export const OTHER_LOADED =
  "Another preset or setlist is loaded than the one the file was chosen for. Nothing was exported.";
export const OTHER_SETLIST = "Another setlist is loaded than the one the file was chosen for. Nothing was exported.";
export const ASK_SCOPE =
  "The bundle holds setlists for more than one place. Replace the loaded setlist only, or all setlists?";

/** Runs one file job, reporting its outcome; another job still running is refused. */
export async function runFileJob(
  jobs: FloorJobService,
  what: PresetFileRequest["what"],
  of: number,
  work: (run: FloorJobRun) => Promise<FloorJobResult>,
): Promise<ServerMessage[]> {
  try {
    const finished = await jobs.run(what, of, work);
    return report(what, finished.outcome ?? (finished.status === "done" ? "Done." : "The file job stopped."));
  } catch (error) {
    return report(what, (error as Error).message);
  }
}

/** The outcome sentence of an import: how many were imported and what should be known. */
export function importOutcome(done: number, notes: readonly string[]): string {
  return [done ? `${done} presets imported.` : "Nothing was imported.", ...notes].join(" ").trim();
}
