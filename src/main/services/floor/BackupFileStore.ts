// Disk-level `.hxb` backup files: encode a FloorBackup with its content files, write it atomically,
// read it back to verify the identity, decode it into a backup plus a content reader, and extract it
// into a new folder without overwriting anything.

import { promises as fs } from "node:fs";
import { dirname } from "node:path";

import { decodeHxb, encodeHxb, type DecodedHxb } from "../../../domain/backend/floorfiles/hxbBackup";
import type { FloorBackup } from "../../../shared/types/floorFiles";
import { ExtractBackupService } from "./ExtractBackupService";

/** Writes a backup file atomically and returns the read-back check result. */
export async function saveBackupFile(
  filePath: string,
  backup: FloorBackup,
  readContent: (ref: string) => Uint8Array | null,
): Promise<boolean> {
  const bytes = await encodeHxb(backup, readContent);
  await fs.mkdir(dirname(filePath), { recursive: true });
  const partial = `${filePath}.partial`;
  await fs.writeFile(partial, bytes);
  await fs.rename(partial, filePath);
  const decoded = await decodeHxb(await fs.readFile(filePath));
  const expectedPresets = backup.setlists.reduce((sum, setlist) => sum + setlist.presets.length, 0);
  const readPresets = decoded.backup.setlists.reduce((sum, setlist) => sum + setlist.presets.length, 0);
  return (
    decoded.backup.identity === backup.identity &&
    decoded.backup.setlists.length === backup.setlists.length &&
    readPresets === expectedPresets &&
    decoded.contents.length === expectedPresets + backup.irs.length
  );
}

/** Reads one `.hxb` file and returns its backup and a reader for the content references it names. */
export async function readBackupFile(
  filePath: string,
): Promise<DecodedHxb & { readContent: (ref: string) => Uint8Array | null }> {
  const decoded = await decodeHxb(await fs.readFile(filePath));
  const contents = new Map(decoded.contents.map((entry) => [entry.ref, entry.bytes]));
  return { ...decoded, readContent: (ref) => contents.get(ref) ?? null };
}

/** Extracts a `.hxb` into a new folder without overwriting existing files. */
export async function extractBackupFile(
  filePath: string,
  folder: string,
): Promise<{ written: number; skipped: number; missing: string[] }> {
  const decoded = await readBackupFile(filePath);
  return new ExtractBackupService(decoded.readContent).extract(decoded.backup, folder);
}
