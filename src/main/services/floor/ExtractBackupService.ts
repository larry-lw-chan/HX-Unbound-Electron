// Writes a backup extract into a new folder: sub-folders are created, an existing file is never replaced,
// and content references that cannot be read are reported rather than invented.

import { promises as fs } from "node:fs";
import { dirname, join } from "node:path";

import { extractEntries } from "../../../domain/backend/floorfiles/extractBackup";
import type { FloorBackup } from "../../../shared/types/floorFiles";

/** Writes a new file; false when that path already exists. */
async function writeNew(path: string, bytes: Uint8Array): Promise<boolean> {
  try {
    await fs.writeFile(path, bytes, { flag: "wx" });
    return true;
  } catch (error) {
    if (error && typeof error === "object" && (error as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw error;
  }
}

export interface ExtractSummary {
  written: number;
  skipped: number;
  missing: string[];
}

export class ExtractBackupService {
  constructor(private readonly read: (ref: string) => Uint8Array | null) {}

  /** Writes every extract entry under `folder`, refusing to replace any existing file. */
  async extract(backup: FloorBackup, folder: string): Promise<ExtractSummary> {
    const { entries, missing } = extractEntries(backup, this.read);
    let written = 0;
    let skipped = 0;
    for (const entry of entries) {
      const path = join(folder, entry.path);
      await fs.mkdir(dirname(path), { recursive: true });
      if (await writeNew(path, entry.bytes)) written += 1;
      else skipped += 1;
    }
    return { written, skipped, missing };
  }
}
