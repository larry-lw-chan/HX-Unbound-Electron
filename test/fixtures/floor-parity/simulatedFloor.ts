// Simulated Floor for the standalone-parity tests: stored places, IRs, settings, favourites,
// capture numbers, Command Center and Global EQ, with fingerprint-checked writes. No USB, no network.

import { createHash } from "node:crypto";

import type {
  Favourite,
  CommandCenterPosition,
  GlobalEqState,
} from "../../../src/shared/types/floorAux";
import type { BackupSetting } from "../../../src/shared/types/floorFiles";
import type {
  PlaceRef,
  PresetFingerprint,
  PresetPlace,
} from "../../../src/shared/types/floorPlaces";

interface StoredPreset {
  name: string;
  content: string;
  saveCount: number;
  damaged: boolean;
}

export type SimulatedWriteResult =
  | { result: "confirmed"; readBack: PresetPlace }
  | { result: "refused"; reason: string };

export interface SimulatedCaptureEntry {
  number: number;
  ampId?: string;
  version: "original" | "light16" | "light14" | "pedal" | "full";
  place?: number;
  name: string;
  identity: string;
}

/** In-memory Floor used by the parity tests. All writes mirror the read-compare-write-read-back rule. */
export class SimulatedFloor {
  private readonly setlistNames = new Map<number, string>();
  private readonly places = new Map<string, StoredPreset>();
  private readonly irs = new Map<number, { name: string; hash: string; bytes: string }>();
  private readonly settingValues = new Map<string, BackupSetting>();
  private favouriteList: Favourite[] = [];
  private captureList: SimulatedCaptureEntry[] = [];
  private commandCenter: CommandCenterPosition[] = [];
  private geqState: GlobalEqState = { on: false, midGain: 0, midGainMost: 6, values: [0, 0, 0] };

  /** Adds or renames a setlist. */
  setSetlist(index: number, name: string): void {
    this.setlistNames.set(index, name);
  }

  /** Lists setlists in index order. */
  setlists(): { index: number; name: string }[] {
    return [...this.setlistNames].sort((a, b) => a[0] - b[0]).map(([index, name]) => ({ index, name }));
  }

  /** Stores preset content without a guard (test setup only). */
  putPreset(ref: PlaceRef, name: string, content: string): void {
    const existing = this.places.get(this.key(ref));
    this.places.set(this.key(ref), {
      name,
      content,
      saveCount: (existing?.saveCount ?? 0) + 1,
      damaged: false,
    });
  }

  /** Marks a place as damaged with its name and opaque bytes. */
  damage(ref: PlaceRef, name = "Damaged"): void {
    const existing = this.places.get(this.key(ref));
    this.places.set(this.key(ref), { name, content: existing?.content ?? "\u0000damaged", saveCount: 1, damaged: true });
  }

  /** Reads one place with its current state and fingerprint. */
  read(ref: PlaceRef): PresetPlace {
    const stored = this.places.get(this.key(ref));
    if (!stored) return { ...ref, state: "empty", name: "", fingerprint: null };
    return {
      ...ref,
      state: stored.damaged ? "damaged" : "valid",
      name: stored.name,
      fingerprint: this.fingerprintOf(stored),
    };
  }

  /** Reads every place of a setlist in number order. */
  list(setlist: number): PresetPlace[] {
    return [...this.places.keys()]
      .map((key) => key.split(":"))
      .filter(([index]) => Number(index) === setlist)
      .map(([index, number]) => this.read({ setlist: Number(index), number: Number(number) }))
      .sort((a, b) => a.number - b.number);
  }

  /** Returns the current fingerprint of a valid place. */
  fingerprint(ref: PlaceRef): PresetFingerprint | null {
    const stored = this.places.get(this.key(ref));
    return stored && !stored.damaged ? this.fingerprintOf(stored) : null;
  }

  /** Writes a place only when the expected fingerprint still matches. */
  writePlace(ref: PlaceRef, name: string, content: string, expected: PresetFingerprint): SimulatedWriteResult {
    const current = this.read(ref);
    if (JSON.stringify(current.fingerprint) !== JSON.stringify(expected))
      return { result: "refused", reason: "The stored place changed before the write." };
    if (current.state === "damaged") return { result: "refused", reason: "A damaged place is not written." };
    this.putPreset(ref, name, content);
    return { result: "confirmed", readBack: this.read(ref) };
  }

  /** Renames a place without changing its content when the expected fingerprint still matches. */
  rename(ref: PlaceRef, name: string, expected: PresetFingerprint): SimulatedWriteResult {
    const stored = this.places.get(this.key(ref));
    if (!stored || JSON.stringify(this.fingerprintOf(stored)) !== JSON.stringify(expected))
      return { result: "refused", reason: "The stored place changed before the rename." };
    if (stored.damaged) return { result: "refused", reason: "A damaged place is not renamed." };
    stored.name = name;
    return { result: "confirmed", readBack: this.read(ref) };
  }

  /** Places an IR in a slot. */
  putIr(slot: number, name: string, bytes: string): void {
    this.irs.set(slot, { name, hash: createHash("sha1").update(bytes).digest("hex"), bytes });
  }

  /** Lists IR slots with their names and hashes. */
  listIrs(): { slot: number; name: string; hash: string }[] {
    return [...this.irs].map(([slot, ir]) => ({ slot, name: ir.name, hash: ir.hash })).sort((a, b) => a.slot - b.slot);
  }

  /** Remembers a named setting with a kind and value. */
  setSetting(setting: BackupSetting): void {
    this.settingValues.set(setting.identifier, setting);
  }

  /** Lists named settings. */
  settings(): BackupSetting[] {
    return [...this.settingValues.values()];
  }

  /** Sets the favourite list. */
  setFavourites(list: Favourite[]): void {
    this.favouriteList = [...list];
  }

  /** Lists favourites. */
  favourites(): Favourite[] {
    return [...this.favouriteList];
  }

  /** Sets capture-store entries. */
  setCaptures(entries: SimulatedCaptureEntry[]): void {
    this.captureList = [...entries];
  }

  /** Lists capture-store entries. */
  captures(): SimulatedCaptureEntry[] {
    return [...this.captureList];
  }

  /** Sets Command Center positions. */
  setCommandCenter(positions: CommandCenterPosition[]): void {
    this.commandCenter = positions.map((position) => ({ ...position }));
  }

  /** Lists Command Center positions. */
  commandCenterPositions(): CommandCenterPosition[] {
    return this.commandCenter.map((position) => ({ ...position }));
  }

  /** Sets the Global EQ state. */
  setGeq(state: GlobalEqState): void {
    this.geqState = { ...state, values: [...state.values] };
  }

  /** Returns the Global EQ state. */
  geq(): GlobalEqState {
    return { ...this.geqState, values: [...this.geqState.values] };
  }

  /** Computes the fingerprint the Floor reports for stored preset content. */
  private fingerprintOf(stored: StoredPreset): PresetFingerprint {
    return {
      length: Buffer.byteLength(stored.content),
      saveCount: stored.saveCount,
      contentSum: createHash("sha1").update(stored.content).digest("hex"),
    };
  }

  /** The map key for a place. */
  private key(ref: PlaceRef): string {
    return `${ref.setlist}:${ref.number}`;
  }
}

/** Creates a Floor with two named setlists and no presets. */
export function emptySimulatedFloor(): SimulatedFloor {
  const floor = new SimulatedFloor();
  floor.setSetlist(1, "Setlist 1");
  floor.setSetlist(2, "Setlist 2");
  return floor;
}
