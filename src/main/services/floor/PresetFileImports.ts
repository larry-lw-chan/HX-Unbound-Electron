// The live preset import side of PresetFileService: .hlx files into the loaded setlist's empty
// places (or a named place), the other-device sentence, and the notes for what could not be used.

import fsp from "node:fs/promises";
import path from "node:path";

import type { ServerMessage } from "../../../shared/protocol/messages";
import type { PresetFileRequest } from "../../../shared/types/floorFiles";
import type { PlaceRef } from "../../../shared/types/floorPlaces";
import { isOtherDevice, translateOtherDevice } from "../../../domain/backend/floorfiles/otherDevices";
import { presetFileKind, type FilePreset } from "../../../domain/backend/floorfiles/presetFiles";
import type { FloorJobRun } from "./FloorJobService";
import type { PresetFileServiceOptions } from "./PresetFileSupport";
import { NO_LOADED, PLACES, importOutcome, readPresetFile, report, runFileJob } from "./PresetFileSupport";

/** Imports .hlx preset files into the first empty places of the loaded setlist, or the place named. */
export async function importPresetsRequest(
  options: PresetFileServiceOptions,
  request: Extract<PresetFileRequest, { what: "importPresets" }>,
): Promise<ServerMessage[]> {
  const loaded = options.port.loaded();
  if (!loaded) return report("importPresets", NO_LOADED);
  return runFileJob(options.jobs, "importPresets", request.paths.length, async (run) => {
    const read = await readImportFiles(request.paths, run);
    if (!read) return { status: "stopped" };
    if (!read.presets.length) return { status: "failed", outcome: read.notes.join(" ") };
    const targets = await importPlaces(options, request.to ?? null, read.presets.length, loaded.setlist);
    if (!targets) return { status: "failed", outcome: "There is no room for the presets." };
    const done = await writeImported(options, targets, read.presets, read.notes, run);
    if (done === null) return { status: "stopped" };
    return { status: "done", outcome: importOutcome(done, read.notes) };
  });
}

/** Reads the chosen .hlx files into presets and says what could not be read; null when stopped. */
async function readImportFiles(
  paths: readonly string[],
  run: FloorJobRun,
): Promise<{ presets: FilePreset[]; notes: string[] } | null> {
  const presets: FilePreset[] = [];
  const notes: string[] = [];
  for (const file of paths) {
    if (run.cancelled()) return null;
    await readImportFile(file, presets, notes);
  }
  return { presets, notes };
}

/** Reads one chosen .hlx file (or names why not) into the import's presets and notes. */
async function readImportFile(file: string, presets: FilePreset[], notes: string[]): Promise<void> {
  const kind = presetFileKind(file);
  if (kind !== "hlx") {
    const why =
      kind === "pgp"
        ? "it is a preset of a POD Go, which cannot be brought to a Helix Floor"
        : "only .hlx presets can be imported here";
    notes.push(`${path.basename(file)} is left out: ${why}.`);
    return;
  }
  const read = readPresetFile(path.basename(file), await fsp.readFile(file));
  if (typeof read === "string") {
    notes.push(`${read}.`);
    return;
  }
  presets.push(read.preset);
  if (read.note) notes.push(read.note);
}

/** Writes each imported preset to its place; null when the player stopped the job. */
async function writeImported(
  options: PresetFileServiceOptions,
  targets: readonly PlaceRef[],
  presets: readonly FilePreset[],
  notes: string[],
  run: FloorJobRun,
): Promise<number | null> {
  let done = 0;
  for (const [at, preset] of presets.entries()) {
    if (run.cancelled()) return null;
    if (await writeFilePreset(options, targets[at] as PlaceRef, preset, notes)) done += 1;
    run.progress(at + 1, presets.length);
  }
  return done;
}

/** Writes one file preset to a place, converting another device's tone and noting what it said. */
export async function writeFilePreset(
  options: PresetFileServiceOptions,
  place: PlaceRef,
  preset: FilePreset,
  notes: string[],
): Promise<boolean> {
  try {
    let tone = preset.tone;
    if (isOtherDevice(preset.device)) {
      const translated = translateOtherDevice(preset.tone, preset.device);
      tone = translated.tone;
      notes.push(`“${preset.name}”: ${translated.note}`);
    }
    const blob = await options.port.blobOf({ ...preset, tone });
    return options.port.writePlace(place, preset.name, blob);
  } catch (error) {
    notes.push(`“${preset.name}” is left out: ${(error as Error).message}.`);
    return false;
  }
}

/** The places imported presets go to: the named start, or the first empty places of the setlist. */
async function importPlaces(
  options: PresetFileServiceOptions,
  to: PlaceRef | null,
  count: number,
  setlist: number,
): Promise<PlaceRef[] | null> {
  if (to) {
    if (to.number + count > PLACES) return null;
    return Array.from({ length: count }, (_, at) => ({ setlist: to.setlist, number: to.number + at }));
  }
  const found: PlaceRef[] = [];
  for (let number = 0; number < PLACES && found.length < count; number += 1) {
    if ((await options.port.readPlace({ setlist, number })).state === "empty") found.push({ setlist, number });
  }
  return found.length === count ? found : null;
}
