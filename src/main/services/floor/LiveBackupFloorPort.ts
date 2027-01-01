// The live ParityFloorPort: whole-Floor reads for backup (stored presets, IRs and named settings), the
// current state a restore plan compares against, and the per-unit writes with expected-before checks.

import { createHash } from "node:crypto";

import type { Catalog } from "../../../domain/backend/helix/hlxModels";
import { toneFromPresetBlob } from "../../../domain/backend/floorfiles/tone";
import { toneToPresetBlob } from "../../../domain/backend/live/liveToneBlob";
import { presetDocument } from "../../../domain/backend/floorfiles/presetFiles";
import { readFileSync } from "node:fs";

import type { BackupDamagedPreset, BackupIr, BackupSetting, FloorBackup } from "../../../shared/types/floorFiles";
import type { PresetPlace } from "../../../shared/types/floorPlaces";
import type { LiveSessionService } from "../../../domain/backend/live";
import type { RestoreCurrentState, RestoreUnit } from "../../../domain/backend/floorplaces/restorePlan";
import type { RestoreUnitOutcome } from "./RestoreJob";
import type { ParityFloorPort } from "./ParityBackupService";
import type { BackupSource, BackupSetlistSource } from "../../../domain/backend/floorplaces/backupPlan";
import { LiveFloorSettingsPort } from "./LiveFloorSettingsPort";
import type { LivePresetPlacePort } from "./LivePresetPlacePort";
import { rebasePresetFingerprint, toneComparable, toneFingerprint, tonePlaceFor, toneSumFor } from "./LiveBackupTone";
import { applyFavouriteUnit, favouriteRecordsOf } from "./LiveBackupFavourites";

/** The hash our IR content refs use for the same bytes. */
function hash(bytes: Uint8Array): string {
  return createHash("sha1").update(bytes).digest("hex");
}

/** The plain JSON value a setting row holds, or undefined for a value a backup cannot carry. */
function settingValue(value: unknown): string | number | boolean | undefined {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  return undefined;
}

export class LiveBackupFloorPort implements ParityFloorPort {
  private readonly settings: LiveFloorSettingsPort;
  private readonly restoreContent = new Map<string, Uint8Array>();
  /** Raw blob content sums already mapped to their canonical tone hash. */
  private readonly toneSums = new Map<string, string>();

  /** Builds the port over the live session and the stored-place port. */
  constructor(
    private readonly session: LiveSessionService,
    private readonly places: LivePresetPlacePort,
    private readonly catalog: Catalog,
  ) {
    this.settings = new LiveFloorSettingsPort(session);
  }

  /** Reads every part this build backs up: setlists, presets, IRs and named settings. */
  async load(report: (done: number, of: number, label?: string) => void): Promise<BackupSource> {
    const names = await this.places.setlistNames();
    const setlists = [];
    const damaged = [];
    let done = 0;
    for (const [index, name] of names.entries()) {
      const part = await this.loadSetlist(index, name);
      setlists.push(part.setlist);
      damaged.push(...part.damaged);
      done += part.count;
      report(done, names.length * 128, name);
    }
    return {
      setlists,
      irs: await this.irList(),
      settings: await this.settingList(),
      favourites: favouriteRecordsOf(this.session),
      userDefaults: [],
      damaged,
    };
  }

  /** Reads one setlist's places into backup entries, damaged places and a count. */
  private async loadSetlist(
    index: number,
    name: string,
  ): Promise<{ setlist: BackupSetlistSource; damaged: BackupDamagedPreset[]; count: number }> {
    const entries: BackupSetlistSource["places"][number][] = [];
    const damaged: BackupDamagedPreset[] = [];
    const found = await this.places.list(index);
    for (const place of found) {
      const bytes = await this.places.readContent(place);
      if (place.state === "valid" && bytes) {
        entries.push({
          place: tonePlaceFor(place, bytes, this.catalog, this.toneSums),
          contentRef: await this.hlxContent(place.name, bytes),
        });
        continue;
      }
      if (place.state === "damaged") {
        damaged.push({
          setlist: index,
          number: place.number,
          name: place.name,
          bytesHex: Buffer.from(bytes ?? new Uint8Array()).toString("hex"),
        });
      }
    }
    return { setlist: { index, name, places: entries }, damaged, count: found.length };
  }

  /** What the Floor holds now, for the restore plan's expected-before comparison. */
  async currentState(): Promise<RestoreCurrentState> {
    const names = await this.places.setlistNames();
    const presets = [];
    for (let setlist = 0; setlist < names.length; setlist += 1) {
      for (const place of await this.places.list(setlist)) {
        const raw = place.fingerprint?.contentSum ?? null;
        presets.push({
          setlist,
          number: place.number,
          fingerprint:
            place.state === "valid" ? await toneSumFor(place, this.places, this.catalog, this.toneSums) : raw,
          damaged: place.state === "damaged",
        });
      }
    }
    const reading = await this.settings.read();
    const rows = reading.status === "current" ? reading.groups.flatMap((group) => group.rows) : [];
    return {
      presets,
      irs: await this.irHashes(),
      settings: rows.map((row) => ({ identifier: row.identifier, value: row.rawValue })),
      favouriteNames: favouriteRecordsOf(this.session).map((item) => item.name),
      setlistNames: names,
    };
  }

  /** Remembers the backup's content by the hashes the restore plan puts in each unit's target. */
  prepareRestore(backup: FloorBackup, read: (ref: string) => Uint8Array | null): void {
    this.restoreContent.clear();
    for (const setlist of backup.setlists) {
      for (const preset of setlist.presets) {
        const key = rebasePresetFingerprint(preset, read(preset.contentRef));
        this.remember(read, preset.contentRef, key);
      }
    }
    for (const ir of backup.irs) this.remember(read, ir.contentRef, ir.hash);
  }

  /** The .hlx document of one stored preset, as the .hxb's content files hold it. */
  private async hlxContent(name: string, blob: Uint8Array): Promise<string> {
    const tone = toneFromPresetBlob(blob, name, this.catalog).tone;
    const document = presetDocument({ name, device: 0x210001, build: "", tone });
    return this.places.storeContent(name, new TextEncoder().encode(JSON.stringify(document)));
  }

  /** Remembers one backup content ref under the key the restore plan uses for it. */
  private remember(read: (ref: string) => Uint8Array | null, ref: string, key: string): void {
    const bytes = read(ref);
    if (bytes) this.restoreContent.set(key, bytes);
  }

  /** Applies one restore unit after its own expected-before check and confirms it by reading it back. */
  async apply(unit: RestoreUnit): Promise<RestoreUnitOutcome> {
    if (unit.kind === "preset") return this.applyPreset(unit);
    if (unit.kind === "ir") return this.applyIr(unit);
    if (unit.kind === "setting") return this.applySetting(unit);
    if (unit.kind === "favourite") return applyFavouriteUnit(this.session, unit);
    return { state: "skipped", reason: `a ${unit.kind} is not changed on the Floor by this build` };
  }

  /** Writes one preset from the backup .hlx content and confirms the read-back tone. */
  private async applyPreset(unit: RestoreUnit): Promise<RestoreUnitOutcome> {
    const place = { setlist: unit.setlist ?? 0, number: unit.number ?? 0 };
    const here = await this.places.read(place);
    const expected =
      here.state === "damaged" ? "damaged" : await toneSumFor(here, this.places, this.catalog, this.toneSums);
    if (expected !== unit.expected) return { state: "skipped", reason: "the stored place changed" };
    const hlx = this.restoreContent.get(unit.target);
    if (!hlx) return { state: "skipped", reason: "the backup content is missing" };
    try {
      const document = JSON.parse(new TextDecoder().decode(hlx)) as { data?: { tone?: Record<string, unknown> } };
      const tone = document.data?.tone;
      if (!tone) return { state: "failed", reason: "the backup holds no preset tone" };
      const original = await this.places.readContent(place);
      const template = original ?? this.session.blob;
      const blob = toneToPresetBlob({ name: unit.name, tone }, template, this.catalog, this.session.models);
      const contentRef = await this.places.storeContent(unit.name, blob);
      const after = await this.places.write({ place, name: unit.name, contentRef, expected: here.fingerprint });
      const read = await this.places.readContent(place);
      const now = read ? toneComparable(toneFromPresetBlob(read, unit.name, this.catalog).tone) : "";
      const want = toneComparable(tone);
      if (now === want && after.state === "valid") return this.confirmPreset(unit, after, read);
      if (original) await this.putBack(place, here.name, original);
      let at = 0;
      while (at < Math.min(now.length, want.length) && now[at] === want[at]) at += 1;
      return {
        state: "failed",
        reason: `the read-back tone differs at ${at}: ${want.slice(at, at + 80)} || ${now.slice(at, at + 80)}`,
      };
    } catch (error) {
      return { state: "failed", reason: error instanceof Error ? error.message : String(error) };
    }
  }

  /** Records the rebuilt preset's tone hash after a confirmed restore. */
  private confirmPreset(unit: RestoreUnit, after: PresetPlace, read: Uint8Array | null): RestoreUnitOutcome {
    if (after.fingerprint && read)
      this.toneSums.set(after.fingerprint.contentSum, toneFingerprint(this.catalog, unit.name, read));
    return { state: "confirmed" };
  }

  /** Puts a place's previous bytes back after a restore check that did not confirm. */
  private async putBack(place: { setlist: number; number: number }, name: string, bytes: Uint8Array): Promise<void> {
    const contentRef = await this.places.storeContent(name, bytes);
    await this.places.write({ place, name, contentRef, expected: null });
  }

  /** Uploads one IR's samples to its slot and confirms the resulting hash. */
  private async applyIr(unit: RestoreUnit): Promise<RestoreUnitOutcome> {
    const slot = unit.slot ?? 0;
    const here = (await this.irHashes()).find((entry) => entry.slot === slot)?.hash ?? null;
    if (here !== unit.expected) return { state: "skipped", reason: "the IR slot changed" };
    const bytes = this.restoreContent.get(unit.target);
    if (!bytes) return { state: "skipped", reason: "the backup content is missing" };
    const samples = JSON.parse(new TextDecoder().decode(bytes)) as number[];
    this.session.editor.uploadIr(slot, unit.ir?.name ?? unit.name, samples);
    const after = (await this.irHashes()).find((entry) => entry.slot === slot)?.hash ?? null;
    return after === unit.target ? { state: "confirmed" } : { state: "failed", reason: "read-back differs" };
  }

  /** Writes one named setting after its shown value matches the plan's expected text. */
  private async applySetting(unit: RestoreUnit): Promise<RestoreUnitOutcome> {
    const reading = await this.settings.read();
    const row = reading.groups.flatMap((group) => group.rows).find((item) => item.identifier === unit.identifier);
    if (!row || JSON.stringify(row.rawValue) !== unit.expected)
      return { state: "skipped", reason: "the setting changed" };
    const value = JSON.parse(unit.target) as unknown;
    if (typeof value !== "number") return { state: "skipped", reason: "this setting value is not writable here" };
    const written = await this.settings.write(unit.identifier ?? "", value);
    if (written !== "confirmed") return { state: written === "unknown" ? "failed" : "skipped", reason: written };
    const after = await this.settings.read();
    const now = after.groups.flatMap((group) => group.rows).find((item) => item.identifier === unit.identifier);
    return JSON.stringify(now?.rawValue) === unit.target ? { state: "confirmed" } : { state: "failed" };
  }

  /** The bytes of one content ref written by load or the restore preparation. */
  readContent(ref: string): Uint8Array | null {
    const held = this.restoreContent.get(ref);
    if (held) return held;
    try {
      return new Uint8Array(readFileSync(ref));
    } catch {
      return null;
    }
  }

  /** Reads the IR slots and their hashes from the Floor. */
  private async irHashes(): Promise<{ slot: number; hash: string }[]> {
    const out: { slot: number; hash: string }[] = [];
    for (const [slot] of this.session.editor.irSlots()) {
      const read = this.session.editor.readIr(slot);
      if (!read) continue;
      out.push({ slot, hash: hash(Buffer.from(JSON.stringify(read[1]))) });
    }
    return out;
  }

  /** Reads every IR's bytes into content files. */
  private async irList(): Promise<BackupIr[]> {
    const out: BackupIr[] = [];
    for (const [slot] of this.session.editor.irSlots()) {
      const read = this.session.editor.readIr(slot);
      if (!read) continue;
      const bytes = Buffer.from(JSON.stringify(read[1]));
      out.push({
        slot,
        name: read[0],
        hash: hash(bytes),
        contentRef: await this.places.storeContent(read[0], bytes),
      });
    }
    return out;
  }

  /** Reads the named settings a backup carries. */
  private async settingList(): Promise<BackupSetting[]> {
    const reading = await this.settings.read();
    if (reading.status !== "current") return [];
    const out: BackupSetting[] = [];
    for (const row of reading.groups.flatMap((group) => group.rows)) {
      const value = settingValue(row.rawValue);
      if (value === undefined) continue;
      out.push({
        identifier: row.identifier,
        name: row.label,
        kind: typeof value === "number" ? "number" : typeof value === "boolean" ? "boolean" : "string",
        value,
        ...(row.range ? { range: row.range } : {}),
      });
    }
    return out;
  }
}
