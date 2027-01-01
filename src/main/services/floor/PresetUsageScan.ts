// Whole-library dependency scan. Every stored preset is listed and, unless its Floor fingerprint
// matches a cached record, read once to find the capture numbers and IR slots it references. A preset
// that cannot be read blocks every answer; a damaged one uses no capture but may use any IR.

import { extractPresetRefs } from "../../../domain/backend/floorpresets/presetRefs";
import type { PlaceRef, PresetPlace } from "../../../shared/types/floorPlaces";
import type { PresetIndexRecord, PresetUsageReport } from "../../../shared/types/floorPresetScan";
import type { FloorPresetIndex } from "./FloorPresetIndex";

/** The Floor reads the scan needs: setlist names, the places they hold and stored preset bytes. */
export interface PresetScanPort {
  setlistNames(): Promise<string[]>;
  list(setlist: number): Promise<PresetPlace[]>;
  readContent(place: PlaceRef): Promise<Uint8Array | null>;
}

export interface PresetScanProgress {
  done: number;
  of: number;
  label?: string;
}

export interface PresetUsageScanOptions {
  progress?: (progress: PresetScanProgress) => void;
  cancelled?: () => boolean;
}

export interface PresetScanResult {
  /** True only when every setlist and place was reached and no preset was unreadable. */
  complete: boolean;
  cancelled: boolean;
  /** Names of the presets that could not be read. */
  blocked: string[];
  places: PresetPlace[];
  records: PresetIndexRecord[];
}

/** What a removal or clearing asks the scan about. */
export interface PresetUsageQuery {
  captureNumber?: number;
  irSlot?: number;
  irHash?: string;
}

const CHUNK = 8;

/** Yields to the event loop so an edit keeps the player's UI responsive between chunks. */
function yieldToLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** Builds a record for a place that could not be read; a damaged place is not unreadable. */
function unreadableRecord(place: PresetPlace, damage: "damaged" | "unreadable"): PresetIndexRecord {
  return {
    setlist: place.setlist,
    number: place.number,
    fingerprint: place.fingerprint ?? { length: 0, saveCount: 0, contentSum: "" },
    readAt: Date.now(),
    captureNumbers: [],
    irSlotNumbers: [],
    irHashes: [],
    damage,
  };
}

export class PresetUsageScan {
  constructor(
    private readonly port: PresetScanPort,
    private readonly index: FloorPresetIndex,
  ) {}

  /** Reads every stored preset, using the cache only where the Floor confirms the fingerprint. */
  async scan(options: PresetUsageScanOptions = {}): Promise<PresetScanResult> {
    const names = await this.port.setlistNames();
    const places = (await this.listAll(names.length)).filter((place) => place.state !== "empty");
    const records: PresetIndexRecord[] = [];
    let done = 0;
    let cancelled = false;
    for (const place of places) {
      if (options.cancelled?.()) {
        cancelled = true;
        break;
      }
      const record = await this.recordOf(place);
      if (record) records.push(record);
      done += 1;
      options.progress?.({ done, of: places.length, label: place.name });
      if (done % CHUNK === 0) await yieldToLoop();
    }
    const blocked = records
      .filter((record) => record.damage === "unreadable")
      .map((record) => this.nameOf(record, places));
    return { complete: !cancelled && blocked.length === 0, cancelled, blocked, places, records };
  }

  /** Lists the places of every setlist, in index order. */
  private async listAll(count: number): Promise<PresetPlace[]> {
    const places: PresetPlace[] = [];
    for (let setlist = 0; setlist < count; setlist += 1) {
      places.push(...(await this.port.list(setlist)));
    }
    return places;
  }

  /** Returns the record for one place: cached when fingerprint-confirmed, otherwise read now. */
  private async recordOf(place: PresetPlace): Promise<PresetIndexRecord | null> {
    if (place.state === "empty") return null;
    if (place.state === "damaged") return unreadableRecord(place, "damaged");
    if (place.state === "unreadable" || place.fingerprint === null) return unreadableRecord(place, "unreadable");
    const cached = this.index.get(place, place.fingerprint);
    if (cached) return cached;
    return this.readRecord(place, place.fingerprint);
  }

  /** Reads one valid place; a failed parse is confirmed by reading it a second time. */
  private async readRecord(place: PresetPlace, fingerprint: PresetIndexRecord["fingerprint"]) {
    const first = await this.port.readContent(place);
    if (first === null) {
      const again = await this.port.readContent(place);
      return again === null ? unreadableRecord(place, "unreadable") : this.refsRecord(place, fingerprint, again);
    }
    const refs = extractPresetRefs(first);
    if (refs) return this.finishRecord(place, fingerprint, refs);
    const again = await this.port.readContent(place);
    if (again === null) return unreadableRecord(place, "unreadable");
    return this.refsRecord(place, fingerprint, again);
  }

  /** Extracts the references of a second read, treating a second failure as damaged. */
  private refsRecord(place: PresetPlace, fingerprint: PresetIndexRecord["fingerprint"], bytes: Uint8Array) {
    const refs = extractPresetRefs(bytes);
    return refs ? this.finishRecord(place, fingerprint, refs) : unreadableRecord(place, "damaged");
  }

  /** Stores a freshly read record in the scan cache. */
  private finishRecord(
    place: PresetPlace,
    fingerprint: PresetIndexRecord["fingerprint"],
    refs: NonNullable<ReturnType<typeof extractPresetRefs>>,
  ): PresetIndexRecord {
    const record: PresetIndexRecord = {
      setlist: place.setlist,
      number: place.number,
      fingerprint,
      readAt: Date.now(),
      captureNumbers: refs.captureNumbers,
      irSlotNumbers: refs.irSlotNumbers,
      irHashes: refs.irHashes,
      damage: "none",
    };
    this.index.set(record);
    return record;
  }

  /** The display name of a record's place, as the last listing reported it. */
  private nameOf(record: PresetIndexRecord, places: readonly PresetPlace[]): string {
    const found = places.find((place) => place.setlist === record.setlist && place.number === record.number);
    return found && found.name.length > 0 ? found.name : `Setlist ${record.setlist + 1} preset ${record.number + 1}`;
  }

  /** Answers which presets use one capture number, IR slot or IR hash. */
  report(result: PresetScanResult, query: PresetUsageQuery): PresetUsageReport {
    const users: string[] = [];
    for (const record of result.records) {
      if (record.damage === "unreadable") continue;
      if (this.matches(record, query)) users.push(this.nameOf(record, result.places));
    }
    const blocked = [...result.blocked];
    const report: PresetUsageReport = {
      users: [...new Set(users)].sort(),
      blocked,
      complete: result.complete && blocked.length === 0,
    };
    if (query.captureNumber !== undefined) report.captureNumber = query.captureNumber;
    if (query.irSlot !== undefined) report.irSlot = query.irSlot;
    if (query.irHash !== undefined) report.irHash = query.irHash;
    return report;
  }

  /** Whether one record is a user (or, when damaged, a possible IR user) of the query. */
  private matches(record: PresetIndexRecord, query: PresetUsageQuery): boolean {
    if (query.captureNumber !== undefined && record.captureNumbers.includes(query.captureNumber))
      return record.damage === "none";
    if (record.damage !== "none") return query.irSlot !== undefined || query.irHash !== undefined;
    if (query.irSlot !== undefined && record.irSlotNumbers.includes(query.irSlot)) return true;
    return query.irHash !== undefined && record.irHashes.includes(query.irHash);
  }
}
