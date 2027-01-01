// The player's per-model parameter defaults kept on this PC as one JSON file in the app data folder.
// A key is the model identity (primary model, composite flag, fx type); a backup carries the same
// records and a restore only adds the keys this PC does not already hold.

import { promises as fs } from "node:fs";

import type { BackupUserDefault } from "../../../shared/types/floorFiles";
import { writeTextAtomic } from "../AtomicFile";

/** Values the player chose for one model's parameters. */
export type UserDefaultValues = Record<string, number | string | boolean>;

/** The model identity a saved default belongs to. */
export interface UserDefaultKey {
  primaryModel: string;
  composite?: boolean;
  fxType?: number;
}

/** The stable key string of a model identity, used in maps and blank-array comparisons. */
export function userDefaultKey(key: UserDefaultKey): string {
  return JSON.stringify([key.primaryModel, Boolean(key.composite), key.fxType ?? 0]);
}

/** Reads the value record of a stored default, refusing anything that is not a scalar map. */
function readable(value: unknown): value is UserDefaultValues {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.values(value as Record<string, unknown>).every(
    (item) => typeof item === "number" || typeof item === "string" || typeof item === "boolean",
  );
}

/** Reads a stored record back into its typed default, or null when it is malformed. */
function readDefault(value: unknown): BackupUserDefault | null {
  if (!value || typeof value !== "object") return null;
  const record = value as { key?: unknown; values?: unknown };
  const key = record.key;
  if (!key || typeof key !== "object") return null;
  const model = key as { primaryModel?: unknown; composite?: unknown; fxType?: unknown };
  if (typeof model.primaryModel !== "string" || model.primaryModel === "") return null;
  if (!readable(record.values)) return null;
  const out: BackupUserDefault = { key: { primaryModel: model.primaryModel }, values: { ...record.values } };
  if (typeof model.composite === "boolean") out.key.composite = model.composite;
  if (typeof model.fxType === "number") out.key.fxType = model.fxType;
  return out;
}

export class UserDefaultsStore {
  private defaults: BackupUserDefault[] = [];

  /** Creates the store over one JSON file. */
  constructor(private readonly file: string) {}

  /** Reads the stores file; a missing or malformed file is an empty store, never a write. */
  async load(): Promise<void> {
    try {
      const parsed: unknown = JSON.parse(await fs.readFile(this.file, "utf8"));
      const records = parsed && typeof parsed === "object" ? (parsed as { defaults?: unknown }).defaults : null;
      this.defaults = Array.isArray(records)
        ? records.map(readDefault).filter((entry): entry is BackupUserDefault => entry !== null)
        : [];
    } catch {
      this.defaults = [];
    }
  }

  /** The stored defaults, copied so callers cannot change the store by accident. */
  list(): BackupUserDefault[] {
    return this.defaults.map((entry) => ({ key: { ...entry.key }, values: { ...entry.values } }));
  }

  /** The player's values for one model, or null when none were saved. */
  get(key: UserDefaultKey): UserDefaultValues | null {
    const wanted = userDefaultKey(key);
    const found = this.defaults.find((entry) => userDefaultKey(entry.key) === wanted);
    return found ? { ...found.values } : null;
  }

  /** Saves the values for one model, replacing any earlier values for that same model. */
  async save(key: UserDefaultKey, values: UserDefaultValues): Promise<void> {
    const record: BackupUserDefault = {
      key: { primaryModel: key.primaryModel },
      values: { ...values },
    };
    if (key.composite !== undefined) record.key.composite = key.composite;
    if (key.fxType !== undefined) record.key.fxType = key.fxType;
    const wanted = userDefaultKey(record.key);
    this.defaults = [...this.defaults.filter((entry) => userDefaultKey(entry.key) !== wanted), record];
    await this.persist();
  }

  /** Forgets one model's defaults; true when there was something to forget. */
  async forget(key: UserDefaultKey): Promise<boolean> {
    const wanted = userDefaultKey(key);
    const kept = this.defaults.filter((entry) => userDefaultKey(entry.key) !== wanted);
    if (kept.length === this.defaults.length) return false;
    this.defaults = kept;
    await this.persist();
    return true;
  }

  /** Adds defaults a backup has that this PC lacks; existing defaults are never replaced. */
  async import(defaults: readonly BackupUserDefault[]): Promise<number> {
    const held = new Set(this.defaults.map((entry) => userDefaultKey(entry.key)));
    let added = 0;
    for (const entry of defaults) {
      const key = userDefaultKey(entry.key);
      if (held.has(key) || !readable(entry.values)) continue;
      held.add(key);
      this.defaults.push({ key: { ...entry.key }, values: { ...entry.values } });
      added += 1;
    }
    if (added > 0) await this.persist();
    return added;
  }

  /** Writes the whole store atomically. */
  private async persist(): Promise<void> {
    await writeTextAtomic(this.file, JSON.stringify({ version: 1, defaults: this.defaults }, null, 2));
  }
}
