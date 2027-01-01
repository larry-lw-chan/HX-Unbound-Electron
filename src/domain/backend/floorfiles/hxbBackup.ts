// Whole-Floor backup content inside an AF6L .hxb: the standard IDXH index, GLOB settings document,
// MNLS setlist names and L6Setlist blocks, plus the app's own IR, favourite and meta blocks. Preset
// content references point at .hlx tone documents; decoded backups carry their content alongside.

import type {
  BackupDamagedPreset,
  BackupFavourite,
  BackupIr,
  BackupPreset,
  BackupSetting,
  BackupUserDefault,
  FloorBackup,
} from "../../../shared/types/floorFiles";
import { backupIdentity } from "../floorplaces/backupPlan";
import { decodeHxbContainer, encodeHxbContainer, type HxbPart } from "./hxb";

const DEVICE_ID = 0x00210001;
const DEVICE_VERSION = 0x03800000;
const SETLIST_SLOTS = 128;
const PRESET_REF = "hxb:preset:";
const IR_REF = "hxb:ir:";

/** Reads an app-managed content reference for the `.hlx`/WAV bytes a backup names. */
export type BackupContentReader = (ref: string) => Uint8Array | null;

/** One decoded content file, addressed by the reference a restored backup's record names. */
interface HxbContent {
  ref: string;
  bytes: Uint8Array;
}

/** A decoded `.hxb` record plus the bytes its content references name. */
export interface DecodedHxb {
  backup: FloorBackup;
  contents: HxbContent[];
}

/** Parses JSON bytes, refusing a malformed document with a readable message. */
function jsonOf(bytes: Uint8Array, what: string): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error(`${what} is not readable JSON.`);
  }
}

/** Narrows a JSON value to a plain object. */
function recordOf(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Encodes a value as UTF-8 JSON bytes. */
function jsonBytes(value: unknown): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(value));
}

/** Reads the tone and portable metadata of one `.hlx` preset document. */
function readHlx(bytes: Uint8Array, name: string): Record<string, unknown> {
  const document = recordOf(jsonOf(bytes, `The preset "${name}"`)) ?? {};
  const data = recordOf(document.data) ?? {};
  const tone = recordOf(data.tone);
  if (!tone) throw new Error(`The preset "${name}" is not an HX Edit tone document.`);
  return data;
}

/** Builds one occupied slot of a setlist: its tone plus the fingerprint the backup read. */
function presetSlot(preset: BackupPreset, read: BackupContentReader): Record<string, unknown> {
  const bytes = read(preset.contentRef);
  if (!bytes) throw new Error(`The preset "${preset.name}" has no readable content.`);
  const data = readHlx(bytes, preset.name);
  const meta = recordOf(data.meta) ?? {};
  const floor = recordOf(meta.hxu_floor) ?? {};
  const hlxMeta = {
    ...meta,
    name: preset.name,
    ...(preset.fingerprint === undefined ? {} : { hxu_floor: { ...floor, fingerprint: preset.fingerprint } }),
  };
  return { meta: hlxMeta, device: DEVICE_ID, device_version: DEVICE_VERSION, tone: data.tone };
}

/** Builds the 128-slot preset array of one setlist, empty slots included to keep their indices. */
function presetSlots(setlist: FloorBackup["setlists"][number], backup: FloorBackup, read: BackupContentReader) {
  const slots: unknown[] = Array.from({ length: SETLIST_SLOTS }, () => ({
    device: DEVICE_ID,
    device_version: DEVICE_VERSION,
  }));
  for (const preset of setlist.presets) {
    if (preset.number < 0 || preset.number >= SETLIST_SLOTS) throw new Error("A preset is outside the Floor's slots.");
    slots[preset.number] = presetSlot(preset, read);
  }
  const damaged = backup.damaged
    .filter((entry) => entry.setlist === setlist.index)
    .map((entry) => ({ number: entry.number, name: entry.name, bytesHex: entry.bytesHex }));
  const data = { name: setlist.name, ...(damaged.length ? { hxu_damaged: damaged } : {}) };
  return { version: 2, schema: "L6Setlist", meta: { name: setlist.name }, data: { meta: data, presets: slots } };
}

/** Builds the `GLOB` document: setting values in `data`, the named tables and identity in `meta`. */
function globDocument(backup: FloorBackup): unknown {
  const data: Record<string, unknown> = {};
  for (const setting of backup.settings) data[setting.identifier] = setting.value;
  return {
    schema: "L6GlobalSettings",
    data,
    meta: {
      hxu_version: backup.version,
      hxu_identity: backup.identity,
      hxu_settings: backup.settings,
      hxu_defaults: backup.userDefaults,
    },
  };
}

/** Builds the app's `FAVS` document, with the Floor form of each favourite under `meta.hxu_floor`. */
function favouritesDocument(favourites: readonly BackupFavourite[]): unknown {
  return {
    schema: "L6Favorites",
    version: 1,
    favourites: favourites.map((favourite) => ({
      block: favourite.block ?? {},
      meta: {
        name: favourite.name,
        hxu_floor: {
          number: favourite.number,
          category: favourite.category,
          symbol: favourite.symbol,
          form: favourite.form,
          floor: favourite.floor,
        },
      },
    })),
  };
}

/** Builds the `IRMD` list of IR slots, names and hashes. */
function irList(irs: readonly BackupIr[]): unknown {
  return {
    schema: "HXUIRList",
    version: 1,
    irs: irs.map((ir) => ({ slot: ir.slot, name: ir.name, hash: ir.hash })),
  };
}

/** Builds the setlist block tag for an index, stored the way a Floor backup stores it. */
function setlistTag(index: number): string {
  return `${String(index).padStart(2, "0").split("").reverse().join("")}LS`;
}

/** Builds the block tag that carries one IR slot. */
function irTag(slot: number): string {
  return `I${slot.toString(16).toUpperCase().padStart(3, "0")}`;
}

/** Builds the IR list block and one block of WAV bytes per IR. */
function irParts(irs: readonly BackupIr[], read: BackupContentReader): HxbPart[] {
  if (!irs.length) return [];
  const parts: HxbPart[] = [{ tag: "IRMD", data: jsonBytes(irList(irs)) }];
  for (const ir of irs) {
    const bytes = read(ir.contentRef);
    if (!bytes) throw new Error(`The IR "${ir.name}" has no readable content.`);
    parts.push({ tag: irTag(ir.slot), data: bytes });
  }
  return parts;
}

/** Builds every block of a backup in the order HX Edit lays them out. */
function backupParts(backup: FloorBackup, read: BackupContentReader, captured: number): HxbPart[] {
  const index = new Uint8Array(24);
  const view = new DataView(index.buffer);
  view.setUint32(0, DEVICE_ID, true);
  view.setUint32(4, DEVICE_VERSION, true);
  view.setUint32(16, captured, true);
  return [
    { tag: "IDXH", data: index, plain: true },
    { tag: "GLOB", data: jsonBytes(globDocument(backup)) },
    { tag: "MNLS", data: jsonBytes(backup.setlists.map((setlist) => setlist.name)), plain: true },
    ...backup.setlists.map((setlist) => ({
      tag: setlistTag(setlist.index),
      data: jsonBytes(presetSlots(setlist, backup, read)),
    })),
    ...(backup.favourites.length ? [{ tag: "FAVS", data: jsonBytes(favouritesDocument(backup.favourites)) }] : []),
    ...irParts(backup.irs, read),
  ];
}

/** Encodes one `FloorBackup` as an `.hxb`, reading the `.hlx` and WAV content its references name. */
export async function encodeHxb(
  backup: FloorBackup,
  read: BackupContentReader,
  captured = Math.floor(Date.now() / 1000),
): Promise<Uint8Array> {
  return encodeHxbContainer({ parts: backupParts(backup, read, captured) });
}

/** Finds the one block with a tag, returning null when a file has none. */
function blockOf(parts: readonly HxbPart[], tag: string): HxbPart | null {
  return parts.find((part) => part.tag === tag) ?? null;
}

/** Reads the GLOB document into its settings, defaults, identity and version. */
function readGlob(part: HxbPart | null): {
  settings: BackupSetting[];
  defaults: BackupUserDefault[];
  identity: string;
  version: number;
} {
  if (!part) throw new Error("The backup has no global settings block.");
  const document = recordOf(jsonOf(part.data, "The backup's global settings")) ?? {};
  const meta = recordOf(document.meta) ?? {};
  return {
    settings: Array.isArray(meta.hxu_settings) ? (meta.hxu_settings as BackupSetting[]) : [],
    defaults: Array.isArray(meta.hxu_defaults) ? (meta.hxu_defaults as BackupUserDefault[]) : [],
    identity: typeof meta.hxu_identity === "string" ? meta.hxu_identity : "",
    version: typeof meta.hxu_version === "number" ? meta.hxu_version : 1,
  };
}

/** Reads the MNLS names block, if the backup carries one. */
function readNames(part: HxbPart | null): string[] {
  if (!part) return [];
  const text = new TextDecoder().decode(part.data);
  return text.split("\0").filter((name) => name.length > 0);
}

/** Reads one favourite entry back to the backup record. */
function favouriteOf(entry: unknown): BackupFavourite | null {
  const item = recordOf(entry);
  const meta = recordOf(item?.meta);
  const name = meta?.name;
  if (typeof name !== "string") return null;
  const floor = recordOf(meta?.hxu_floor) ?? {};
  const favourite: BackupFavourite = { name };
  if (typeof floor.number === "number") favourite.number = floor.number;
  if (typeof floor.category === "string") favourite.category = floor.category;
  if (typeof floor.symbol === "string") favourite.symbol = floor.symbol;
  if (typeof floor.form === "string") favourite.form = floor.form;
  const block = recordOf(item?.block);
  if (block) favourite.block = block;
  const floorForm = recordOf(floor.floor);
  if (floorForm) favourite.floor = floorForm;
  return favourite;
}

/** Reads the FAVS block, defaulting to an empty list when the backup has none. */
function readFavourites(part: HxbPart | null): BackupFavourite[] {
  if (!part) return [];
  const document = recordOf(jsonOf(part.data, "The backup's favourites")) ?? {};
  const entries = Array.isArray(document.favourites) ? document.favourites : [];
  return entries.flatMap((entry) => {
    const favourite = favouriteOf(entry);
    return favourite ? [favourite] : [];
  });
}

/** Reads a preset slot's name and fingerprint, or null for an empty slot. */
function presetMeta(entry: unknown): { name: string; fingerprint?: BackupPreset["fingerprint"] } | null {
  const meta = recordOf(recordOf(entry)?.meta);
  const name = meta?.name;
  if (typeof name !== "string" || name.length === 0) return null;
  const floor = recordOf(meta?.hxu_floor);
  const raw = recordOf(floor?.fingerprint);
  const fingerprint =
    raw && typeof raw.length === "number" && typeof raw.saveCount === "number" && typeof raw.contentSum === "string"
      ? { length: raw.length, saveCount: raw.saveCount, contentSum: raw.contentSum }
      : undefined;
  return fingerprint ? { name, fingerprint } : { name };
}

/** Reads the 128 preset slots of one setlist block into the backup's place records. */
function readPresets(
  index: number,
  info: Record<string, unknown>,
): {
  presets: BackupPreset[];
  contents: HxbContent[];
} {
  const data = recordOf(info.data) ?? {};
  const slots = Array.isArray(data.presets) ? data.presets : [];
  const presets: BackupPreset[] = [];
  const contents: HxbContent[] = [];
  for (const [number, entry] of slots.entries()) {
    const meta = presetMeta(entry);
    const tone = recordOf(recordOf(entry)?.tone);
    if (!meta || !tone) continue;
    const ref = `${PRESET_REF}${index}:${number}`;
    const document = { data: { meta: { name: meta.name }, tone } };
    presets.push({
      setlist: index,
      number,
      name: meta.name,
      contentRef: ref,
      ...(meta.fingerprint ? { fingerprint: meta.fingerprint } : {}),
    });
    contents.push({ ref, bytes: jsonBytes(document) });
  }
  return { presets, contents };
}

/** Reads one setlist block, including its damaged list, into the backup's records. */
function readSetlist(
  index: number,
  part: HxbPart,
  fallbackName: string,
): { setlist: FloorBackup["setlists"][number]; contents: HxbContent[]; damaged: BackupDamagedPreset[] } {
  const info = recordOf(jsonOf(part.data, "A backup setlist")) ?? {};
  const data = recordOf(info.data) ?? {};
  const meta = recordOf(data.meta) ?? {};
  const name = typeof meta.name === "string" ? meta.name : fallbackName;
  const { presets, contents } = readPresets(index, info);
  const damaged = Array.isArray(meta.hxu_damaged)
    ? (meta.hxu_damaged as { number: number; name: string; bytesHex: string }[]).map((entry) => ({
        ...entry,
        setlist: index,
      }))
    : [];
  return { setlist: { index, name, presets }, contents, damaged };
}

/** Matches an `SL00` or `00LS` setlist tag and returns its index. */
function setlistIndexOf(tag: string): number | null {
  const match = /^SL(\d\d)$/.exec(tag) ?? /^(\d)(\d)LS$/.exec(tag);
  if (!match) return null;
  const digits = tag.startsWith("SL") ? match[1] : `${match[2]}${match[1]}`;
  return Number(digits);
}

/** Reads every setlist block, sorted by device index. */
function readSetlists(parts: readonly HxbPart[]): {
  setlists: FloorBackup["setlists"];
  contents: HxbContent[];
  damaged: BackupDamagedPreset[];
} {
  const setlists: FloorBackup["setlists"] = [];
  const contents: HxbContent[] = [];
  const damaged: BackupDamagedPreset[] = [];
  const names = readNames(blockOf(parts, "MNLS"));
  for (const part of parts) {
    const index = setlistIndexOf(part.tag);
    if (index === null) continue;
    if (setlists.some((setlist) => setlist.index === index)) throw new Error("A setlist appears twice in the backup.");
    const read = readSetlist(index, part, names[index] ?? "");
    setlists.push(read.setlist);
    contents.push(...read.contents);
    damaged.push(...read.damaged);
  }
  setlists.sort((a, b) => a.index - b.index);
  return { setlists, contents, damaged };
}

/** Reads the IR list and IR blocks into the backup's records. */
function readIrs(parts: readonly HxbPart[]): { irs: BackupIr[]; contents: HxbContent[] } {
  const list = blockOf(parts, "IRMD");
  if (!list) return { irs: [], contents: [] };
  const document = recordOf(jsonOf(list.data, "The backup's IR list")) ?? {};
  const entries = Array.isArray(document.irs) ? document.irs : [];
  const irs: BackupIr[] = [];
  const contents: HxbContent[] = [];
  for (const entry of entries) {
    const item = recordOf(entry) ?? {};
    if (typeof item.slot !== "number" || typeof item.name !== "string" || typeof item.hash !== "string") continue;
    const part = blockOf(parts, irTag(item.slot));
    if (!part) continue;
    const ref = `${IR_REF}${item.slot}`;
    irs.push({ slot: item.slot, name: item.name, hash: item.hash, contentRef: ref });
    contents.push({ ref, bytes: part.data });
  }
  return { irs, contents };
}

/** Decodes one `.hxb` file into its backup record and the content files the references name. */
export async function decodeHxb(bytes: Uint8Array): Promise<DecodedHxb> {
  const { parts } = await decodeHxbContainer(bytes);
  const glob = readGlob(blockOf(parts, "GLOB"));
  const { setlists, contents, damaged } = readSetlists(parts);
  const irs = readIrs(parts);
  const record: Omit<FloorBackup, "identity"> = {
    format: "hxb",
    version: glob.version,
    setlists,
    irs: irs.irs,
    settings: glob.settings,
    favourites: readFavourites(blockOf(parts, "FAVS")),
    userDefaults: glob.defaults,
    damaged,
  };
  const backup: FloorBackup = { ...record, identity: glob.identity || backupIdentity(record) };
  return { backup, contents: [...contents, ...irs.contents] };
}
