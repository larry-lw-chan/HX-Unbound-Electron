// Keeps the content a write replaces as a file inside the app data folder. If the file cannot be
// written, callers must not write the replacement.

import { promises as fs } from "node:fs";
import { join } from "node:path";

/** True when two filesystem errors are the same code. */
function hasCode(error: unknown, code: string): boolean {
  return !!error && typeof error === "object" && (error as NodeJS.ErrnoException).code === code;
}

/** Replaces characters that are unsafe in a file name, keeping a readable base. */
function safeName(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9._ -]/g, "_").trim();
  return cleaned || "untitled";
}

/** Writes a new file, returning null when that name already exists. */
async function writeNew(target: string, bytes: Uint8Array): Promise<string | null> {
  try {
    await fs.writeFile(target, bytes, { flag: "wx" });
    return target;
  } catch (error) {
    if (hasCode(error, "EEXIST")) return null;
    throw error;
  }
}

export class ReplacedContentStore {
  constructor(private readonly dataFolder: string) {}

  /** Writes the bytes that are about to be replaced; an existing file is never overwritten. */
  async keep(kind: "preset" | "favourite", name: string, bytes: Uint8Array): Promise<string> {
    const folder = join(this.dataFolder, kind === "preset" ? "replaced presets" : "replaced favourites");
    await fs.mkdir(folder, { recursive: true });
    const extension = kind === "favourite" ? ".fav" : ".hlx";
    const base = safeName(name).replace(new RegExp(`${extension.replace(".", "\\.")}$`, "i"), "");
    for (let attempt = 1; attempt < 10_000; attempt += 1) {
      const suffix = attempt === 1 ? "" : ` (${attempt})`;
      const written = await writeNew(join(folder, base + suffix + extension), bytes);
      if (written !== null) return written;
    }
    throw new Error("The replaced content could not be kept as a file.");
  }
}
