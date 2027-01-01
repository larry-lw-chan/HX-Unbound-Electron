// Workbench overlay slice: toast, sticky notice, confirmation dialogs, picture picker and the tuner toggle.

import type { ConfirmModel, LeaveModel, PicturePickerModel } from "../models";
import type { WorkbenchSliceCreator, WorkbenchStore } from "./types";

export interface OverlaySlice {
  toast: string;
  toastId: number;
  sticky: string;
  firmwareDismissed: string;
  confirm: ConfirmModel | null;
  leave: LeaveModel | null;
  picturePicker: PicturePickerModel | null;
  tunerOpen: boolean;
  /** The open auxiliary panel (Command Center, Global EQ, Favorites), or null. */
  auxPanel: AuxPanel | null;
  dropTransfers: DropTransferRow[];
  showToast(text: string): void;
  clearToast(): void;
  setSticky(text: string): void;
  dismissFirmware(text: string): void;
  setConfirm(confirm: ConfirmModel | null): void;
  setLeave(leave: LeaveModel | null): void;
  setPicturePicker(picturePicker: PicturePickerModel | null): void;
  toggleTuner(): void;
  setTunerOpen(open: boolean): void;
  setAuxPanel(panel: AuxPanel | null): void;
  setDropTransfers(rows: DropTransferRow[]): void;
  updateDropTransfer(id: string, patch: Partial<DropTransferRow>): void;
}

type AuxPanel = "commandCenter" | "globalEq" | "favorites";

export interface DropTransferRow {
  id: string;
  drawer: "captures" | "irs";
  name: string;
  state:
    | "queued"
    | "preparing"
    | "writing"
    | "verifying"
    | "confirmed"
    | "unchanged"
    | "refused"
    | "unknown"
    | "cancelled"
    | "failed";
  label: string;
  detail: string;
}

export const createOverlaySlice: WorkbenchSliceCreator<OverlaySlice> = (set, get) => ({
  toast: "",
  toastId: 0,
  sticky: "",
  firmwareDismissed: "",
  confirm: null,
  leave: null,
  picturePicker: null,
  tunerOpen: false,
  auxPanel: null,
  dropTransfers: [],
  /** Shows a short toast, refreshing its timer identity and closing any open confirmation. */
  showToast: (text) => set((state) => ({ toast: String(text || ""), toastId: state.toastId + 1, confirm: null })),
  /** Clears a visible toast; an already-empty toast is a no-op. */
  clearToast: () => {
    if (!get().toast) return;
    set({ toast: "" });
  },
  /** Shows or clears the persistent sticky session notice. */
  setSticky: (text) => set({ sticky: String(text || "") }),
  /** Remembers the firmware warning the user dismissed. */
  dismissFirmware: (text) => set({ firmwareDismissed: String(text || "") }),
  /** Opens or closes the confirmation/input prompt dialog. */
  setConfirm: (confirm) => set({ confirm }),
  /** Opens or closes the unsaved-preset leave dialog. */
  setLeave: (leave) => set({ leave }),
  /** Opens or closes the capture picture picker. */
  setPicturePicker: (picturePicker) => set({ picturePicker }),
  /** Flips the tuner overlay visibility. */
  toggleTuner: () => set((state) => ({ tunerOpen: !state.tunerOpen })),
  /** Sets the tuner overlay visibility explicitly. */
  setTunerOpen: (open) => set({ tunerOpen: open }),
  /** Opens one auxiliary panel, or closes it when given null. */
  setAuxPanel: (auxPanel) => set({ auxPanel }),
  /** Replaces the visible rows for the latest desktop drop batch. */
  setDropTransfers: (dropTransfers) => set({ dropTransfers }),
  /** Updates one per-file row without touching another file's outcome. */
  updateDropTransfer: (id, patch) =>
    set((state) => ({
      dropTransfers: state.dropTransfers.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    })),
});

/** Reports whether any overlay currently blocks the page. */
export function selectOverlayOpen(state: WorkbenchStore): boolean {
  return Boolean(state.confirm || state.leave || state.picturePicker || state.sticky);
}
