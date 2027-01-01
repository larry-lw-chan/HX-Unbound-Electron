// Renderer client for the stored-place actions: Save As, copy, paste, insert, move, rename and the
// ticket answer. It only sends `places` asks and reads the latest places answer the host sent.

import type { PlaceRef, PlacesEvent, PresetIdentity } from "../../../shared/types/floorPlaces";
import type { WorkbenchStoreApi } from "../store/types";

/** One stored-place operation as the preset list asks for it. */
export class PlaceActionsService {
  constructor(
    private readonly store: WorkbenchStoreApi,
    private readonly ask: (name: string, value?: unknown) => void,
  ) {}

  /** The latest stored-place answer, or null before the page asked anything. */
  latest(): PlacesEvent | null {
    return this.store.getState().server.places ?? null;
  }

  /** Asks for the places of one setlist. */
  read(setlist: number): void {
    this.ask("places", { what: "read", setlist });
  }

  /** Copies the chosen stored presets, holding their content at copy time. */
  copy(from: PlaceRef[]): void {
    this.ask("places", { what: "copy", from });
  }

  /** Pastes the held copy starting at a place. */
  paste(from: PlaceRef[], to: PlaceRef): void {
    this.ask("places", { what: "paste", from, to });
  }

  /** Inserts the held copy before or after a place; the rest shift down. */
  insert(from: PlaceRef[], at: PlaceRef, after: boolean): void {
    this.ask("places", { what: "insert", from, at, after });
  }

  /** Moves stored presets to sit before or after a place in the same setlist. */
  move(from: PlaceRef[], at: PlaceRef, after: boolean): void {
    this.ask("places", { what: "move", from, at, after });
  }

  /** Saves the loaded preset to a chosen setlist place and name. */
  saveAs(setlist: number, number: number, name: string, seen: PresetIdentity): void {
    this.ask("places", { what: "saveAs", setlist, number, name, seen });
  }

  /** Renames a stored preset after the name and content the page showed. */
  rename(setlist: number, number: number, name: string, seen: PresetIdentity): void {
    this.ask("places", { what: "rename", setlist, number, name, seen });
  }

  /** Renames a setlist. */
  renameSetlist(setlist: number, name: string): void {
    this.ask("places", { what: "renameSetlist", setlist, name });
  }

  /** Answers a pending confirmation ticket. */
  go(ticket: string): void {
    this.ask("places", { what: "go", ticket });
  }

  /** Voids a pending confirmation or copy. */
  cancel(): void {
    this.ask("places", { what: "cancel" });
  }
}
