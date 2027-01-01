// Host-side whole-Floor backup, extract, restore and resume. It ties the injected Floor read/write
// port to the job service, the durable journal and the .hxb files on disk; native dialogs choose paths.

import { copyFile, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import {
  backupState,
  planRestore,
  type RestoreCurrentState,
  type RestorePart,
} from "../../../domain/backend/floorplaces/restorePlan";
import type { ServerMessage } from "../../../shared/protocol/messages";
import { notice } from "../libraryFiles";
import { extractBackupFile, readBackupFile, saveBackupFile } from "./BackupFileStore";
import { runBackupJob, type BackupJobPort } from "./BackupJob";
import { FloorJobJournal } from "./FloorJobJournal";
import type { FloorJobService } from "./FloorJobService";
import { runRestoreJob, type RestoreUnitOutcome, type RestoreUnitPort } from "./RestoreJob";
import type { UserDefaultsStore } from "./UserDefaultsStore";

/** The Floor operations a whole-Floor backup/restore needs; the USB worker supplies them in production. */
export interface ParityFloorPort {
  /** Reads every part of the Floor, reporting progress through the job handle. */
  load(
    report: (done: number, of: number, label?: string) => void,
  ): Promise<import("../../../domain/backend/floorplaces/backupPlan").BackupSource>;
  /** Writes one restore unit after its own expected-before check and read-back. */
  apply(
    unit: import("../../../domain/backend/floorplaces/restorePlan").RestoreUnit,
  ): Promise<import("./RestoreJob").RestoreUnitOutcome>;
  /** Re-reads the Floor after a reconnect, or confirms the final Floor state. */
  refresh?(): Promise<void>;
  verify?(): Promise<boolean>;
  /** Reads the bytes named by a BackupSource contentRef. */
  readContent(ref: string): Uint8Array | null;
  /** Reads what the Floor currently holds, so a restore only writes what differs. */
  currentState(): Promise<RestoreCurrentState>;
  /** Hands the restore plan's content hashes to the bytes the plan names. */
  prepareRestore?(
    backup: import("../../../shared/types/floorFiles").FloorBackup,
    read: (ref: string) => Uint8Array | null,
  ): void;
}

/** The native file dialogs this service needs, free of Electron imports for node:test. */
export interface ParityBackupDialog {
  saveBackup(): Promise<string | null>;
  openBackup(): Promise<string | null>;
  chooseExtractFolder(): Promise<string | null>;
}

export interface ParityBackupOptions {
  jobs: FloorJobService;
  dataFolder: string;
  dialog: ParityBackupDialog;
  floor: ParityFloorPort;
  /** The PC's per-model user defaults; when injected they ride in the backup and are restored here. */
  defaults?: UserDefaultsStore;
  now?: () => number;
}

/** Restorable parts in their document order. */
const ALL_RESTORE_PARTS: readonly RestorePart[] = [
  "presets",
  "setlistNames",
  "irs",
  "settings",
  "favourites",
  "userDefaults",
];

/** Hosts every whole-Floor backup action a page can ask for. */
export class ParityBackupService {
  private readonly journal: FloorJobJournal;
  private readonly safetyPath: string;
  private readonly targetPath: string;
  private readonly metaPath: string;

  /** Initializes the backup service with its journal and kept backup paths. */
  constructor(private readonly options: ParityBackupOptions) {
    this.journal = new FloorJobJournal(join(options.dataFolder, "restore-journal.json"));
    this.safetyPath = join(options.dataFolder, "safety-backup.hxb");
    this.targetPath = join(options.dataFolder, "restore-target.hxb");
    this.metaPath = join(options.dataFolder, "restore-target.json");
  }

  /** Creates a verified .hxb at the path the player chose. */
  async create(target?: string): Promise<ServerMessage[]> {
    const chosen = target ?? (await this.options.dialog.saveBackup());
    if (!chosen) return [];
    const { outcome } = await this.writeBackup(chosen);
    return notice(outcome ?? "Backup finished.");
  }

  /** Extracts a chosen .hxb into a new folder without overwriting. */
  async extract(source?: string, folder?: string): Promise<ServerMessage[]> {
    const chosen = source ?? (await this.options.dialog.openBackup());
    if (!chosen) return [];
    const into = folder ?? (await this.options.dialog.chooseExtractFolder());
    if (!into) return [];
    const result = await extractBackupFile(chosen, into);
    const missing = result.missing.length ? ` ${result.missing.length} content file(s) were missing.` : "";
    return notice(`Extracted ${result.written} file(s)${result.skipped ? `, ${result.skipped} kept` : ""}.${missing}`);
  }

  /** Reports the units a chosen backup's selected parts would restore, without writing to the Floor. */
  async preview(source?: string, parts: readonly RestorePart[] = ALL_RESTORE_PARTS): Promise<ServerMessage[]> {
    const chosen = source ?? (await this.options.dialog.openBackup());
    if (!chosen) return [];
    const read = await readBackupFile(chosen);
    this.options.floor.prepareRestore?.(read.backup, read.readContent);
    const plan = planRestore(read.backup, await this.currentState(), parts);
    return [
      {
        type: "restorePreview",
        restore: {
          path: chosen,
          parts: plan.parts,
          units: plan.units as unknown as Array<Record<string, unknown>>,
        },
      },
    ];
  }

  /** What the Floor and this PC hold now: the Floor reading plus the keys of the PC's user defaults. */
  private async currentState(): Promise<RestoreCurrentState> {
    const state = await this.options.floor.currentState();
    const defaults = this.options.defaults;
    if (!defaults) return state;
    await defaults.load();
    return { ...state, userDefaultKeys: defaults.list().map((entry) => JSON.stringify(entry.key)) };
  }

  /** Takes a safety backup, then restores the chosen parts from a chosen .hxb. */
  async restore(parts: readonly RestorePart[] = ALL_RESTORE_PARTS, source?: string): Promise<ServerMessage[]> {
    const chosen = source ?? (await this.options.dialog.openBackup());
    if (!chosen) return [];
    const read = await readBackupFile(chosen);
    const { backup } = read;
    const { identity: safetyHash } = await this.writeBackup(this.safetyPath);
    await copyFile(chosen, this.targetPath);
    await writeFile(this.metaPath, JSON.stringify({ backupHash: backup.identity }));
    this.options.floor.prepareRestore?.(backup, read.readContent);
    const plan = planRestore(backup, await this.currentState(), parts);
    const { outcome } = await this.runRestore(plan, safetyHash);
    return notice(outcome ?? "Restore finished.");
  }

  /** Continues the journaled restore against the same safety backup. */
  async restoreContinue(): Promise<ServerMessage[]> {
    const saved = await this.journal.load();
    if (!saved) return notice("There is no restore to continue.");
    const read = await readBackupFile(this.targetPath);
    const { backup } = read;
    const meta = await this.readMeta();
    if (!meta || meta.backupHash !== backup.identity)
      return notice("The kept backup does not match the restore journal.");
    const safety = await readBackupFile(this.safetyPath);
    if (safety.backup.identity !== saved.safetyBackupHash)
      return notice("The safety backup does not match the restore journal.");
    this.options.floor.prepareRestore?.(backup, read.readContent);
    const plan = planRestore(backup, backupState(safety.backup), readParts(saved.parts));
    const { outcome } = await this.runRestore(plan, saved.safetyBackupHash);
    return notice(outcome ?? "Restore finished.");
  }

  /** Reads the identity of the backup the interrupted restore was reading. */
  private async readMeta(): Promise<{ backupHash: string } | null> {
    try {
      const meta = JSON.parse(await readFile(this.metaPath, "utf8")) as { backupHash?: unknown };
      return typeof meta.backupHash === "string" ? { backupHash: meta.backupHash } : null;
    } catch {
      return null;
    }
  }

  /** Runs a backup job that writes and reads back one .hxb file, returning its identity. */
  private async writeBackup(target: string): Promise<{ outcome?: string; identity: string }> {
    const { floor, jobs } = this.options;
    let identity = "";
    const port: BackupJobPort = {
      load: async (report) => {
        const source = await floor.load(report);
        const defaults = this.options.defaults;
        if (!defaults) return source;
        await defaults.load();
        return { ...source, userDefaults: defaults.list() };
      },
      save: async (backup) => {
        identity = backup.identity;
        await saveBackupFile(target, backup, floor.readContent.bind(floor));
      },
      verify: async (backup) => (await readBackupFile(target)).backup.identity === backup.identity,
    };
    const view = await runBackupJob(jobs, port);
    return { outcome: view.outcome, identity };
  }

  /** Runs the restore over a plan with the shared journal and injected Floor port. */
  private runRestore(
    plan: ReturnType<typeof planRestore>,
    safetyBackupHash: string,
  ): Promise<import("../../../shared/types/floorPlaces").FloorJobView> {
    return runRestoreJob({
      jobs: this.options.jobs,
      journal: this.journal,
      plan,
      safetyBackupHash,
      port: this.restorePort(),
      ...(this.options.now ? { now: this.options.now } : {}),
    });
  }

  /** The restore port: user-default units go to this PC's store, every other unit to the Floor port. */
  private restorePort(): RestoreUnitPort {
    const floor = this.options.floor;
    return {
      apply: (unit) => (unit.kind === "userDefault" ? this.applyUserDefault(unit) : floor.apply(unit)),
      ...(floor.refresh ? { refresh: () => floor.refresh?.() ?? Promise.resolve() } : {}),
      ...(floor.verify ? { verify: () => floor.verify?.() ?? Promise.resolve(true) } : {}),
    };
  }

  /** Adds one restored model default to this PC's store; a default this PC already has stays as it is. */
  private async applyUserDefault(
    unit: import("../../../domain/backend/floorplaces/restorePlan").RestoreUnit,
  ): Promise<RestoreUnitOutcome> {
    const defaults = this.options.defaults;
    if (!defaults || !unit.userDefault) return { state: "skipped", reason: "user defaults are not stored on this PC" };
    await defaults.load();
    const added = await defaults.import([unit.userDefault]);
    return added > 0 ? { state: "confirmed" } : { state: "unchanged" };
  }
}

/** Narrows the journal's part names back to the restore planner's parts. */
function readParts(parts: readonly string[]): RestorePart[] {
  return parts.filter((part): part is RestorePart => (ALL_RESTORE_PARTS as readonly string[]).includes(part));
}
