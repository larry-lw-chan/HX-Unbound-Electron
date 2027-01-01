// Renderer backup/long-job asks: the shared server snapshot owns the job and places views; this service
// only sends the whole-Floor backup actions and reads the current view.

import type { FloorJobView, PlacesEvent } from "../../../shared/types/floorPlaces";
import type { WorkbenchStoreApi } from "../store/types";
import type { FirmwareCapabilityState } from "../../../shared/types/floorFirmware";
import { backupAvailability, type BackupAvailability } from "../../../domain/backend/floorplaces/backupAvailability";

export class BackupService {
  constructor(
    private readonly store: WorkbenchStoreApi,
    private readonly ask: (name: string, value?: unknown) => void,
  ) {}

  /** Whether backup/restore may take part with this connection, or the stated reason. */
  availability(connected: boolean, state: FirmwareCapabilityState | null): BackupAvailability {
    return backupAvailability(connected, state);
  }

  /** The running or last whole-Floor job. */
  current(): FloorJobView | null {
    return this.store.getState().server.job ?? null;
  }

  /** The latest stored-place message (names, ask, done). */
  places(): PlacesEvent | null {
    return this.store.getState().server.places ?? null;
  }

  /** Creates a whole-Floor backup file (asks the host for the file dialog). */
  create(): void {
    this.ask("choose", { kind: "backup" });
  }

  /** Extracts a chosen backup file into a new folder. */
  extract(): void {
    this.ask("choose", { kind: "extractBackup" });
  }

  /** Opens the restore wizard for a chosen backup file. */
  restore(): void {
    this.ask("choose", { kind: "restoreBackup" });
  }

  /** Stops the running whole-Floor job between whole units. */
  stop(): void {
    this.ask("backup", { what: "filesStop" });
  }

  /** Continues a stopped restore. */
  resume(): void {
    this.ask("backup", { what: "restoreContinue" });
  }
}
