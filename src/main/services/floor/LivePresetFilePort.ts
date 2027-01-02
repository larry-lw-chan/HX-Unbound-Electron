// The live implementation of PresetFilePort: the stored-place port for read/write, the connected
// session's edit buffer and model context, and the shared .hlx tone codec for the file formats.

import type { Catalog } from "../../../domain/backend/helix/hlxModels";
import { toneFromPresetBlob } from "../../../domain/backend/floorfiles/tone";
import type { LiveSessionService } from "../../../domain/backend/live";
import { toneToPresetBlob } from "../../../domain/backend/live/liveToneBlob";
import type { FilePreset } from "../../../domain/backend/floorfiles/presetFiles";
import type { PlaceRef } from "../../../shared/types/floorPlaces";
import type { LivePresetPlacePort } from "./LivePresetPlacePort";
import type { PresetFilePlace, PresetFilePort } from "./PresetFileSupport";

export class LivePresetFilePort implements PresetFilePort {
  /** Builds the port over the stored-place port, the live session and the HLX catalog. */
  constructor(
    private readonly places: LivePresetPlacePort,
    private readonly session: LiveSessionService,
    private readonly catalog: Catalog,
  ) {}

  /** The Floor's setlist names. */
  setlistNames(): Promise<string[]> {
    return this.places.setlistNames();
  }

  /** One place's state and name for the file export's empty/damaged checks. */
  async readPlace(place: PlaceRef): Promise<PresetFilePlace> {
    const read = await this.places.read(place);
    return { state: read.state, name: read.name };
  }

  /** The stored bytes of one place. */
  readPreset(place: PlaceRef): Promise<Uint8Array | null> {
    return this.places.readContent(place);
  }

  /** Writes imported preset bytes to a place, reporting the read-back confirmation. */
  async writePlace(place: PlaceRef, name: string, blob: Uint8Array): Promise<boolean> {
    try {
      const before = await this.places.read(place);
      const contentRef = await this.places.storeContent(name, blob);
      const after = await this.places.write({ place, name, contentRef, expected: before.fingerprint });
      return after.state === "valid" && after.name === name;
    } catch {
      return false;
    }
  }

  /** Renames one setlist through the connected editor and reports its read-back confirmation. */
  renameSetlist(index: number, name: string): Promise<boolean> {
    return this.places.renameSetlist(index, name);
  }

  /** The loaded preset as the file service names it. */
  loaded(): { setlist: number; number: number; name: string } | null {
    const current = this.session.currentPreset;
    return { setlist: current.setlist, number: current.preset, name: current.name };
  }

  /** The live edit buffer, including edits not yet saved. */
  editBuffer(): Uint8Array {
    return this.session.editor.editBuffer();
  }

  /** The tone JSON for stored or buffered preset bytes. */
  toneOf(blob: Uint8Array, name: string): Record<string, unknown> {
    return toneFromPresetBlob(blob, name, this.catalog).tone;
  }

  /** The preset blob a file tone stands for, built over the current edit buffer as the block layout. */
  async blobOf(preset: FilePreset): Promise<Uint8Array> {
    return toneToPresetBlob(
      { name: preset.name, tone: preset.tone },
      this.editBuffer(),
      this.catalog,
      this.session.models,
    );
  }
}
