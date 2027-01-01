// Builds the restore plan: one unit per place, IR slot, setting or favourite that differs from what the
// Floor holds now. Anything that must not be written is listed as skipped with a reason; a restore only
// writes units whose expected-before value is still what the safety read saw.

import type {
  BackupFavourite,
  BackupIr,
  BackupSetting,
  BackupUserDefault,
  FloorBackup,
} from "../../../shared/types/floorFiles";
import type { RestoreJournal } from "../../../shared/types/floorPlaces";
import { classifySetting } from "./restorableSettings";

export type RestorePart = "presets" | "irs" | "settings" | "favourites" | "setlistNames" | "userDefaults";

export type RestoreUnitKind = "preset" | "ir" | "setting" | "favourite" | "setlistName" | "userDefault";

export interface RestoreUnit {
  kind: RestoreUnitKind;
  /** The name the player saw when the plan was shown. */
  name: string;
  setlist?: number;
  number?: number;
  slot?: number;
  identifier?: string;
  /** What the Floor must still show before this unit is written; null means an empty place. */
  expected: string | null;
  /** What is to be written. */
  target: string;
  state: "write" | "unchanged" | "skipped";
  reason?: string;
  /** The full record to restore, when one exists for this unit's kind. */
  favourite?: BackupFavourite;
  /** True for the unit that removes a favourite the backup does not list. */
  removeFavourite?: boolean;
  ir?: BackupIr;
  setting?: BackupSetting;
  userDefault?: BackupUserDefault;
}

export interface CurrentPlace {
  setlist: number;
  number: number;
  fingerprint: string | null;
  /** The place currently holds bytes that are not a whole preset; a restore may replace it. */
  damaged?: boolean;
}

export interface RestoreCurrentState {
  presets: readonly CurrentPlace[];
  irs: readonly { slot: number; hash: string }[];
  settings: readonly { identifier: string; value: unknown }[];
  favouriteNames: readonly string[];
  /** Setlist names by setlist index; absent means the Floor did not report them. */
  setlistNames?: readonly string[];
  /** User-default keys already on this PC, in the same string form the backup key produces. */
  userDefaultKeys?: readonly string[];
}

export interface RestorePlan {
  parts: RestorePart[];
  units: RestoreUnit[];
}

/** A stable string for a setting value so two values can be compared. */
function valueText(value: unknown): string {
  return JSON.stringify(value);
}

/** Adds the preset units for the chosen part. */
function planPresets(backup: FloorBackup, current: RestoreCurrentState, units: RestoreUnit[]): void {
  for (const setlist of backup.setlists) {
    for (const preset of setlist.presets) {
      const here = current.presets.find((place) => place.setlist === preset.setlist && place.number === preset.number);
      const expected = here?.damaged ? "damaged" : (here?.fingerprint ?? null);
      const target = preset.fingerprint?.contentSum ?? preset.contentRef;
      units.push({
        kind: "preset",
        name: preset.name,
        setlist: preset.setlist,
        number: preset.number,
        expected,
        target,
        state: expected === target ? "unchanged" : "write",
      });
    }
  }
  for (const damaged of backup.damaged) {
    units.push({
      kind: "preset",
      name: damaged.name,
      setlist: damaged.setlist,
      number: damaged.number,
      expected: null,
      target: damaged.bytesHex,
      state: "skipped",
      reason: "damaged in the backup",
    });
  }
}

/** Adds the IR units for the chosen part. */
function planIrs(backup: FloorBackup, current: RestoreCurrentState, units: RestoreUnit[]): void {
  for (const ir of backup.irs) {
    const expected = current.irs.find((entry) => entry.slot === ir.slot)?.hash ?? null;
    units.push({
      kind: "ir",
      name: ir.name,
      slot: ir.slot,
      expected,
      target: ir.hash,
      state: expected === ir.hash ? "unchanged" : "write",
      ir,
    });
  }
}

/** Adds the settings units, naming those that must not be written. */
function planSettings(backup: FloorBackup, current: RestoreCurrentState, units: RestoreUnit[]): void {
  for (const setting of backup.settings) {
    const number = Number(setting.identifier);
    const here = current.settings.find((entry) => entry.identifier === setting.identifier);
    const expected = here ? valueText(here.value) : null;
    const target = valueText(setting.value);
    const disposition = classifySetting(number, setting.value);
    const skipped = !disposition.write ? { state: "skipped" as const, reason: disposition.disposition } : null;
    units.push({
      kind: "setting",
      name: setting.name,
      identifier: setting.identifier,
      expected,
      target,
      ...(skipped ?? { state: expected === target ? "unchanged" : "write" }),
      setting,
    });
  }
}

/** Adds the favourite units; a differing list is rebuilt (old names removed first), an empty backup changes nothing. */
function planFavourites(backup: FloorBackup, current: RestoreCurrentState, units: RestoreUnit[]): void {
  if (backup.favourites.length === 0) return;
  const same =
    backup.favourites.length === current.favouriteNames.length &&
    backup.favourites.every((favourite, index) => favourite.name === current.favouriteNames[index]);
  if (!same) {
    for (const name of current.favouriteNames) {
      units.push({ kind: "favourite", name, expected: name, target: "", state: "write", removeFavourite: true });
    }
  }
  for (const favourite of backup.favourites) {
    units.push({
      kind: "favourite",
      name: favourite.name,
      expected: same ? favourite.name : null,
      target: favourite.name,
      state: same ? "unchanged" : "write",
      favourite,
    });
  }
}

/** Adds one unit for each setlist whose name differs. */
function planSetlistNames(backup: FloorBackup, current: RestoreCurrentState, units: RestoreUnit[]): void {
  for (const setlist of backup.setlists) {
    const expected = current.setlistNames?.[setlist.index] ?? null;
    units.push({
      kind: "setlistName",
      name: setlist.name,
      setlist: setlist.index,
      expected,
      target: setlist.name,
      state: expected === setlist.name ? "unchanged" : "write",
    });
  }
}

/** Adds one unit for each user default this PC does not hold. */
function planUserDefaults(backup: FloorBackup, current: RestoreCurrentState, units: RestoreUnit[]): void {
  const held = new Set(current.userDefaultKeys ?? []);
  for (const entry of backup.userDefaults) {
    const key = JSON.stringify(entry.key);
    units.push({
      kind: "userDefault",
      name: entry.key.primaryModel,
      identifier: key,
      expected: held.has(key) ? key : null,
      target: key,
      state: held.has(key) ? "unchanged" : "write",
      userDefault: entry,
    });
  }
}

/** Reads the state a safety backup recorded, so a resumed restore compares against what the player confirmed. */
export function backupState(backup: FloorBackup): RestoreCurrentState {
  const presets: CurrentPlace[] = [];
  for (const setlist of backup.setlists) {
    for (const preset of setlist.presets) {
      presets.push({
        setlist: preset.setlist,
        number: preset.number,
        fingerprint: preset.fingerprint?.contentSum ?? null,
      });
    }
  }
  for (const damaged of backup.damaged) {
    presets.push({ setlist: damaged.setlist, number: damaged.number, fingerprint: null, damaged: true });
  }
  const setlistNames: string[] = [];
  for (const setlist of backup.setlists) setlistNames[setlist.index] = setlist.name;
  return {
    presets,
    irs: backup.irs.map((ir) => ({ slot: ir.slot, hash: ir.hash })),
    settings: backup.settings.map((setting) => ({ identifier: setting.identifier, value: setting.value })),
    favouriteNames: backup.favourites.map((favourite) => favourite.name),
    setlistNames,
    userDefaultKeys: backup.userDefaults.map((entry) => JSON.stringify(entry.key)),
  };
}

/** Plans a restore of the chosen parts against what the Floor holds now. */
export function planRestore(
  backup: FloorBackup,
  current: RestoreCurrentState,
  parts: readonly RestorePart[],
): RestorePlan {
  const units: RestoreUnit[] = [];
  if (parts.includes("presets")) planPresets(backup, current, units);
  if (parts.includes("irs")) planIrs(backup, current, units);
  if (parts.includes("settings")) planSettings(backup, current, units);
  if (parts.includes("favourites")) planFavourites(backup, current, units);
  if (parts.includes("setlistNames")) planSetlistNames(backup, current, units);
  if (parts.includes("userDefaults")) planUserDefaults(backup, current, units);
  return { parts: [...parts], units };
}

/** The units that a confirmed restore may actually write. */
export function writeUnits(plan: RestorePlan): RestoreUnit[] {
  return plan.units.filter((unit) => unit.state === "write");
}

/** A short human key for one restore unit, used in the journal and the preview. */
function unitLabel(unit: RestoreUnit): string {
  if (unit.kind === "preset") return `preset ${unit.setlist}:${unit.number} ${unit.name}`;
  if (unit.kind === "ir") return `ir ${unit.slot} ${unit.name}`;
  if (unit.kind === "setting") return `setting ${unit.identifier} ${unit.name}`;
  if (unit.kind === "setlistName") return `setlist ${unit.setlist} ${unit.name}`;
  if (unit.kind === "userDefault") return `user default ${unit.name}`;
  return unit.removeFavourite ? `favourite ${unit.name} (remove)` : `favourite ${unit.name}`;
}

/** Builds the durable journal for a planned restore, tied to the identity of the safety backup. */
export function journalFor(plan: RestorePlan, safetyBackupHash: string, now: number = Date.now()): RestoreJournal {
  const units = plan.units.map((unit) => ({
    unit: unitLabel(unit),
    expected: unit.expected ?? "",
    target: unit.target,
    state: unit.state === "skipped" ? ("skipped" as const) : ("planned" as const),
    ...(unit.reason === undefined ? {} : { reason: unit.reason }),
  }));
  return {
    id: `restore-${now}`,
    safetyBackupHash,
    parts: [...plan.parts],
    plan: units,
    status: "planned",
    progress: { done: 0, of: units.filter((unit) => unit.state === "planned").length },
    startedAt: now,
    updatedAt: now,
  };
}
