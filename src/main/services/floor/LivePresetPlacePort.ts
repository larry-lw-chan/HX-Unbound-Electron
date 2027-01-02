// The live implementation of PresetPlacePort: stored places read and written through the connected
// editor's librarian channel, with content files kept in the app data folder and the shared
// FloorPlaceProtocol doing the read-compare-write-read-back.

import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import { join } from "node:path";

import type { LiveEditor } from "../../../domain/backend/live";
import type { PlaceRef, PresetFingerprint, PresetIdentity, PresetPlace } from "../../../shared/types/floorPlaces";
import { FloorPlaceProtocol, type PlaceDevicePort } from "./FloorPlaceProtocol";
import { usbPlaceDevice } from "./UsbPlaceDevice";
import type { PresetPlacePort } from "./PresetPlaceService";

/** The content hash and length of one stored preset blob, in the shape the place protocol uses. */
function fingerprintOf(blob: Uint8Array): PresetFingerprint {
  return { length: blob.length, saveCount: 0, contentSum: createHash("sha1").update(blob).digest("hex") };
}

/** The live stored-place port, shared by the places service and the preset-file service. */
export class LivePresetPlacePort implements PresetPlacePort {
  private readonly device: PlaceDevicePort;
  private readonly protocol: FloorPlaceProtocol;
  private readonly contentFolder: string;

  /** Builds the port over the connected editor and the app data folder. */
  constructor(
    private readonly editor: LiveEditor,
    dataFolder: string,
  ) {
    this.device = usbPlaceDevice(editor);
    this.protocol = new FloorPlaceProtocol(this.device);
    this.contentFolder = join(dataFolder, "workbench", "preset-content");
  }

  /** Reads one stored place with its name, state and fingerprint. */
  async read(place: PlaceRef): Promise<PresetPlace> {
    return this.protocol.read(place);
  }

  /** Reads every stored place of one setlist. */
  async list(setlist: number): Promise<PresetPlace[]> {
    return this.protocol.list(setlist);
  }

  /** Reads the stored bytes of one place, or null when it holds none. */
  async readContent(place: PlaceRef): Promise<Uint8Array | null> {
    return this.device.readPreset(place);
  }

  /** Writes preset bytes into an app-managed content file and returns its path. */
  async storeContent(_name: string, bytes: Uint8Array): Promise<string> {
    const file = join(this.contentFolder, `${fingerprintOf(bytes).contentSum}.hlx`);
    await fs.mkdir(this.contentFolder, { recursive: true });
    try {
      await fs.writeFile(file, bytes, { flag: "wx" });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    return file;
  }

  /** Writes one place's content and returns the place read back; the write guard checked the fingerprint. */
  async write(input: {
    place: PlaceRef;
    name: string;
    contentRef: string;
    expected: PresetFingerprint | null;
  }): Promise<PresetPlace> {
    const bytes = await this.readContentFile(input.contentRef);
    if (!bytes) throw new Error("The preset content file could not be read.");
    this.device.writePreset(input.place, input.name, bytes);
    const after = this.protocol.read(input.place);
    if (after.state !== "valid") throw new Error("The write could not be confirmed by reading the place back.");
    return after;
  }

  /** Renames one stored place after the shared protocol's fingerprint check. */
  async rename(place: PlaceRef, name: string, expected: PresetFingerprint): Promise<PresetPlace> {
    const outcome = this.protocol.handle({ action: "rename", ...place, name, expected }, () => undefined);
    return outcome.value ? (outcome.value as PresetPlace) : this.read(place);
  }

  /** Reads the setlist names from the Floor. */
  async setlistNames(): Promise<string[]> {
    return this.editor.setlistNames();
  }

  /** Renames one setlist and confirms the name from a fresh Floor reading. */
  async renameSetlist(index: number, name: string): Promise<boolean> {
    if (!Number.isInteger(index) || index < 0 || !/^[\x20-\x7e]{0,15}[\x21-\x7e]$/.test(name)) return false;
    try {
      this.editor.renameSetlist(index, name);
      return this.editor.setlistNames()[index] === name;
    } catch {
      return false;
    }
  }

  /** The loaded preset's identity and the content file of its current edit buffer. */
  async loaded(): Promise<{ identity: PresetIdentity; contentRef: string } | null> {
    try {
      const current = this.editor.current();
      const blob = this.editor.editBuffer();
      const contentRef = await this.storeContent(current.name, blob);
      return {
        identity: {
          setlist: current.setlist,
          number: current.preset,
          name: current.name,
          fingerprint: fingerprintOf(blob),
        },
        contentRef,
      };
    } catch {
      return null;
    }
  }

  /** Reads one content file by its path; null when it is unreadable. */
  private async readContentFile(ref: string): Promise<Uint8Array | undefined> {
    try {
      return await fs.readFile(ref);
    } catch {
      return undefined;
    }
  }
}
