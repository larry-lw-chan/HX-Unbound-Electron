// Live preset files: export stored or loaded presets to HX Edit's .hlx/.hls/.hlb and import them
// back through the stored-place port — with the loaded-setlist or all-setlists choice, empty places
// in a file left as they are, optional setlist names, the other-device sentence and one
// FloorJobService job at a time. The files are read and written only after a job starts.

import fsp from "node:fs/promises";
import path from "node:path";

import type { ServerMessage } from "../../../shared/protocol/messages";
import type { PresetFileRequest } from "../../../shared/types/floorFiles";
import {
  bundlePayload,
  presetDocument,
  presetFileKind,
  setlistPayload,
  type FilePreset,
  type FileSetlist,
} from "../../../domain/backend/floorfiles/presetFiles";
import type { FloorJobRun, FloorJobResult } from "./FloorJobService";
import { importOutcome } from "./PresetFileSupport";
import {
  ASK_SCOPE,
  NO_LOADED,
  NO_TARGET,
  OTHER_LOADED,
  OTHER_SETLIST,
  PLACES,
  readHlsFile,
  readHlbFile,
  report,
  runFileJob,
} from "./PresetFileSupport";
import { importPresetsRequest, writeFilePreset } from "./PresetFileImports";
import type { PresetFileServiceOptions } from "./PresetFileSupport";

export type { PresetFilePlace, PresetFilePort, PresetFileServiceOptions } from "./PresetFileSupport";

export class PresetFileService {
  constructor(private readonly options: PresetFileServiceOptions) {}

  /** Answers one runtime-validated preset-file request. */
  handle(request: PresetFileRequest): Promise<ServerMessage[]> {
    const what = request.what;
    if (what === "exportPreset") return this.exportLoaded(request);
    if (what === "exportSetlist") return this.exportSetlist(request);
    if (what === "exportBundle") return this.exportBundle(request);
    if (what === "importPresets") return importPresetsRequest(this.options, request);
    return what === "importSetlist" ? this.importSetlist(request) : this.importBundle(request);
  }

  /** Runs one file job, reporting its outcome; another job still running is refused. */
  private job(
    what: PresetFileRequest["what"],
    of: number,
    work: (run: FloorJobRun) => Promise<FloorJobResult>,
  ): Promise<ServerMessage[]> {
    return runFileJob(this.options.jobs, what, of, work);
  }

  /** Exports the loaded preset as it is now, including edits that are not saved. */
  private async exportLoaded(request: Extract<PresetFileRequest, { what: "exportPreset" }>): Promise<ServerMessage[]> {
    const port = this.options.port;
    const loaded = port.loaded();
    if (!loaded) return report("exportPreset", NO_LOADED);
    if (request.seen && (request.seen.setlist !== loaded.setlist || request.seen.number !== loaded.number))
      return report("exportPreset", OTHER_LOADED);
    const target = request.paths?.[0];
    if (!target) return report("exportPreset", NO_TARGET);
    return this.job("exportPreset", 1, async () => {
      const tone = port.toneOf(port.editBuffer(), loaded.name);
      const preset: FilePreset = { name: loaded.name, device: 0x210001, build: "", tone };
      await fsp.writeFile(target, JSON.stringify(presetDocument(preset)));
      return { status: "done", outcome: `Exported to ${path.basename(target)}` };
    });
  }

  /** Exports one stored setlist, with its places as they are stored (empty places left empty). */
  private async exportSetlist(
    request: Extract<PresetFileRequest, { what: "exportSetlist" }>,
  ): Promise<ServerMessage[]> {
    const port = this.options.port;
    const loaded = port.loaded();
    if (!loaded) return report("exportSetlist", NO_LOADED);
    if (request.seen && request.seen.setlist !== loaded.setlist) return report("exportSetlist", OTHER_SETLIST);
    const target = request.paths?.[0];
    if (!target) return report("exportSetlist", NO_TARGET);
    return this.job("exportSetlist", PLACES, async (run) => {
      const made = await this.setlistPlaces(loaded.setlist, run);
      const content = this.options.containers.write(setlistPayload(made.setlist), undefined, ".hls", made.setlist.name);
      await fsp.writeFile(target, await content);
      return { status: "done", outcome: made.text };
    });
  }

  /** Exports every setlist as a bundle (.hlb). */
  private async exportBundle(request: Extract<PresetFileRequest, { what: "exportBundle" }>): Promise<ServerMessage[]> {
    const port = this.options.port;
    if (!port.loaded()) return report("exportBundle", NO_LOADED);
    const target = request.paths?.[0];
    if (!target) return report("exportBundle", NO_TARGET);
    const names = await port.setlistNames();
    return this.job("exportBundle", names.length, async (run) => {
      const made: FileSetlist[] = [];
      let count = 0;
      for (const [index, name] of names.entries()) {
        if (run.cancelled()) return { status: "stopped" };
        const one = await this.setlistPlaces(index, run, name);
        made.push(one.setlist);
        count += one.count;
        run.progress(index + 1, names.length, name);
      }
      await fsp.writeFile(
        target,
        await this.options.containers.write(bundlePayload(made), undefined, ".hlb", "Bundle"),
      );
      return { status: "done", outcome: `${count} presets exported to ${path.basename(target)}.` };
    });
  }

  /** Reads one setlist's stored places into the file shape, one progress step a place. */
  private async setlistPlaces(
    setlist: number,
    run: FloorJobRun,
    name?: string,
  ): Promise<{ setlist: FileSetlist; count: number; text: string }> {
    const port = this.options.port;
    const setlistName = name ?? (await port.setlistNames())[setlist] ?? "";
    const presets: (FilePreset | null)[] = Array.from({ length: PLACES }, () => null);
    const damaged: string[] = [];
    for (let number = 0; number < PLACES; number += 1) {
      if (run.cancelled()) break;
      const read = await port.readPlace({ setlist, number });
      if (read.state === "damaged") damaged.push(`${setlist + 1}:${number + 1}`);
      const preset = read.state === "valid" ? await this.storedPreset(setlist, number) : null;
      if (preset) presets[number] = preset;
      run.progress(number + 1, PLACES);
    }
    const count = presets.filter(Boolean).length;
    const says = damaged.length ? ` Not exported, because damaged: ${damaged.join(", ")}.` : "";
    return { setlist: { name: setlistName, presets }, count, text: `${count} presets.${says}` };
  }

  /** One stored preset as the file shape; null when the place is empty, damaged or unreadable. */
  private async storedPreset(setlist: number, number: number): Promise<FilePreset | null> {
    const port = this.options.port;
    const place = { setlist, number };
    const read = await port.readPlace(place);
    const bytes = read.state === "valid" ? await port.readPreset(place) : null;
    if (!bytes) return null;
    return { name: read.name, device: 0x210001, build: "", tone: port.toneOf(bytes, read.name) };
  }

  /** Imports a .hls setlist file over the loaded setlist (places a file leaves empty stay as they are). */
  private async importSetlist(
    request: Extract<PresetFileRequest, { what: "importSetlist" }>,
  ): Promise<ServerMessage[]> {
    const loaded = this.options.port.loaded();
    if (!loaded) return report("importSetlist", NO_LOADED);
    const file = request.paths[0] as string;
    if (presetFileKind(file) !== "hls")
      return report("importSetlist", `${path.basename(file)} is not a setlist file (.hls).`);
    return this.job("importSetlist", 2, async (run) => {
      const setlist = await readHlsFile(this.options.containers, file);
      return this.applySetlists([{ index: loaded.setlist, setlist }], request.names === true, run);
    });
  }

  /** Imports a .hlb bundle: the loaded setlist only or all setlists, after the question is answered. */
  private async importBundle(request: Extract<PresetFileRequest, { what: "importBundle" }>): Promise<ServerMessage[]> {
    const loaded = this.options.port.loaded();
    if (!loaded) return report("importBundle", NO_LOADED);
    const file = request.paths[0] as string;
    if (presetFileKind(file) !== "hlb")
      return report("importBundle", `${path.basename(file)} is not a bundle file (.hlb).`);
    if (!request.scope) return report("importBundle", `${ASK_SCOPE} Answer scope: loaded or all.`);
    return this.job("importBundle", 2, async (run) => {
      const all = await readHlbFile(this.options.containers, file);
      const take =
        request.scope === "all"
          ? all.map((setlist, index) => ({ index, setlist }))
          : [{ index: loaded.setlist, setlist: all[loaded.setlist] ?? { name: "", presets: [] } }];
      return this.applySetlists(take, request.names === true, run);
    });
  }

  /** Writes one file preset to every non-empty place of each chosen setlist, then optionally names them. */
  private async applySetlists(
    entries: readonly { index: number; setlist: FileSetlist }[],
    names: boolean,
    run: FloorJobRun,
  ): Promise<FloorJobResult> {
    const notes: string[] = [];
    let done = 0;
    for (const { index, setlist } of entries) {
      const got = await this.applySetlist(index, setlist, names, notes, run);
      if (got === null) return { status: "stopped" };
      done += got;
    }
    return { status: "done", outcome: importOutcome(done, notes) };
  }

  /** Writes one setlist's non-empty file places; null when the player stopped the job. */
  private async applySetlist(
    index: number,
    setlist: FileSetlist,
    names: boolean,
    notes: string[],
    run: FloorJobRun,
  ): Promise<number | null> {
    let done = 0;
    for (let number = 0; number < PLACES; number += 1) {
      if (run.cancelled()) return null;
      const preset = setlist.presets[number];
      if (preset && (await writeFilePreset(this.options, { setlist: index, number }, preset, notes))) done += 1;
    }
    if (names && setlist.name && !(await this.options.port.renameSetlist(index, setlist.name)))
      notes.push(`The setlist ${index + 1} could not take the file's name.`);
    return done;
  }
}
