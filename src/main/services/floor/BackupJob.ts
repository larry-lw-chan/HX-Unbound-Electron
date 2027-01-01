// Runs one whole-Floor backup job: read the Floor through an injected port, assemble the backup record,
// hand it to the save port and verify the written backup before reporting success.

import type { FloorBackup } from "../../../shared/types/floorFiles";
import type { FloorJobView } from "../../../shared/types/floorPlaces";
import { buildBackup, type BackupSource } from "../../../domain/backend/floorplaces/backupPlan";
import type { FloorJobService } from "./FloorJobService";

export interface BackupJobPort {
  /** Reads every part and reports progress through the job handle. */
  load(report: (done: number, of: number, label?: string) => void): Promise<BackupSource>;
  /** Writes the backup to its file and reads it back. */
  save(backup: FloorBackup): Promise<void>;
  /** Re-reads the written file and compares it with the Floor; false fails the job. */
  verify?(backup: FloorBackup): Promise<boolean>;
}

/** Runs the whole-Floor backup through the shared job service. */
export async function runBackupJob(jobs: FloorJobService, port: BackupJobPort): Promise<FloorJobView> {
  return jobs.run("backup", 1, async (run) => {
    run.progress(0, 1, "Reading the Floor");
    const source = await port.load((done, of, label) => run.progress(done, of, label));
    const backup = buildBackup(source);
    run.progress(1, 1, "Writing the backup");
    await port.save(backup);
    if (port.verify && !(await port.verify(backup))) {
      return { status: "failed", outcome: "The backup read back does not match what was read.", resumable: false };
    }
    const presets = backup.setlists.reduce((sum, setlist) => sum + setlist.presets.length, 0);
    return {
      status: "done",
      outcome: `Backup saved: ${presets} preset${presets === 1 ? "" : "s"}, ${backup.irs.length} IRs, ${backup.favourites.length} favourites, ${backup.damaged.length} damaged kept.`,
      resumable: false,
    };
  });
}
