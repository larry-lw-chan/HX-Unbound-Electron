// HX Edit preset files without the container: a `.hlx` preset document, a `.hls` setlist payload and
// a `.hlb` bundle payload. A setlist holds 128 places (an empty place is {}), a bundle up to 8
// setlists; each preset entry carries its name, device number, tone and the build it was made on.

import { isRecord } from "../helix/wireMsgpack";
import { FileProblem } from "./fileProblem";

const SNAPSHOTS = 128;
const SETLISTS = 8;

/** One preset as an HX Edit file holds it. */
export interface FilePreset {
  name: string;
  device: number;
  build: string;
  /** The preset's metronome bytes as hex, when the file has them. */
  metronome?: string;
  tone: Record<string, unknown>;
}

/** One setlist as a `.hls` payload holds it: a name and 128 places, an empty place null. */
export interface FileSetlist {
  name: string;
  presets: (FilePreset | null)[];
}

/** The name of a preset entry; an entry without a name shows as "New Preset". */
function presetName(meta: Record<string, unknown>): string {
  const name = meta.name;
  return typeof name === "string" ? name : "New Preset";
}

/** Reads one preset entry; null for an empty place (no tone). */
function filePresetOf(entry: unknown, fallbackDevice: number): FilePreset | null {
  if (!isRecord(entry) || !isRecord(entry.tone)) return null;
  const meta = isRecord(entry.meta) ? entry.meta : {};
  const device = typeof entry.device === "number" ? entry.device : fallbackDevice;
  const preset: FilePreset = {
    name: presetName(meta),
    device,
    build: typeof meta.build_sha === "string" ? meta.build_sha : "",
    tone: entry.tone,
  };
  if (typeof meta.hx_unbound_metronome === "string") preset.metronome = meta.hx_unbound_metronome;
  return preset;
}

/** Reads the payload of a `.hlx` preset document. */
export function readHlxDocument(data: Uint8Array | string): FilePreset {
  let document: unknown;
  try {
    document = JSON.parse(typeof data === "string" ? data : new TextDecoder("utf-8", { fatal: true }).decode(data));
  } catch {
    throw new FileProblem("The file is damaged, or no file of HX Edit.");
  }
  if (!isRecord(document)) throw new FileProblem("The file is no file of HX Edit.");
  if (document.schema !== "L6Preset") throw new FileProblem("The file is not a preset of HX Edit.");
  const entry = filePresetOf(document.data, 0x210001);
  if (!entry) throw new FileProblem("The file holds no preset.");
  return entry;
}

/** The preset entry an HX Edit `.hlx` file holds for one preset. */
export function presetEntry(preset: FilePreset): Record<string, unknown> {
  const meta: Record<string, unknown> = { name: preset.name, build_sha: preset.build };
  if (preset.metronome !== undefined) meta.hx_unbound_metronome = preset.metronome;
  return { device: preset.device, device_version: 0, meta, tone: preset.tone };
}

/** Reads one setlist entry (`{meta, presets}`) with at most 128 places. */
function readSetlistEntry(entry: unknown, device: number): FileSetlist {
  if (!isRecord(entry) || !Array.isArray(entry.presets) || entry.presets.length > SNAPSHOTS)
    throw new FileProblem("The file holds no setlist.");
  const meta = isRecord(entry.meta) ? entry.meta : {};
  const presets = entry.presets.map((item) => filePresetOf(item, device));
  while (presets.length < SNAPSHOTS) presets.push(null);
  return { name: typeof meta.name === "string" ? meta.name : "", presets };
}

/** Reads the payload of a `.hls` setlist file. */
export function readSetlistPayload(payload: unknown): FileSetlist {
  if (!isRecord(payload)) throw new FileProblem("The file holds no setlist.");
  return readSetlistEntry(payload, 0x210001);
}

/** Reads the payload of a `.hlb` bundle file; 1..8 setlists. */
export function readBundlePayload(payload: unknown): FileSetlist[] {
  const setlists = isRecord(payload) ? payload.setlists : undefined;
  if (!Array.isArray(setlists) || setlists.length === 0 || setlists.length > SETLISTS)
    throw new FileProblem("The file holds no setlists.");
  return setlists.map((entry) => readSetlistEntry(entry, 0x210001));
}

/** The payload a `.hls` container wraps for one setlist. */
export function setlistPayload(setlist: FileSetlist): Record<string, unknown> {
  const places = setlist.presets.slice(0, SNAPSHOTS);
  while (places.length < SNAPSHOTS) places.push(null);
  return { meta: { name: setlist.name }, presets: places.map((preset) => (preset ? presetEntry(preset) : {})) };
}

/** The payload a `.hlb` container wraps for a bundle's setlists. */
export function bundlePayload(setlists: readonly FileSetlist[]): Record<string, unknown> {
  return { setlists: setlists.map(setlistPayload) };
}

/** The `.hlx` document one preset writes: its schema, version and data entry. */
export function presetDocument(preset: FilePreset): Record<string, unknown> {
  return { schema: "L6Preset", version: 6, data: presetEntry(preset) };
}

/** A preset file's kind by its suffix: the three HX Edit files, a POD Go file, or something else. */
export type PresetFileKind = "hlx" | "hls" | "hlb" | "pgp" | "other";

/** The kind of a file the player chose, by its suffix. */
export function presetFileKind(filename: string): PresetFileKind {
  const found = /\.[a-z0-9]+$/i.exec(filename);
  const suffix = found ? found[0].toLowerCase() : "";
  if (suffix === ".hlx" || suffix === ".hls" || suffix === ".hlb") return suffix.slice(1) as "hlx" | "hls" | "hlb";
  return suffix === ".pgp" ? "pgp" : "other";
}

/** What a POD Go preset file is refused with on this app. */
export const POD_GO_REFUSAL = "it is a preset of a POD Go, which cannot be brought to a Helix Floor";
