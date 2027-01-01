// Renderer tone-preview actions. On store-capable firmware the live slot action routes a preview through a temporary
// capture-store location; on IR-slot firmware it keeps the existing slot-128 preview path.

type PreviewAsk = (name: string, value?: unknown) => void;

/** Starts or ends a preview on the selected NAM block through the live slot service. */
export function toggleCapturePreview(ask: PreviewAsk, captureId: string, active: boolean): void {
  if (active) ask("levels", { do: "end" });
  else ask("levels", { do: "pick", arg: captureId });
}

/** Restarts the selected TONE3000 capture preview through the live tray's shared preview route. */
export function previewTone3000(ask: PreviewAsk): void {
  ask("tray", { do: "preview" });
}

/** Ends the TONE3000 preview by its trial identity through the live tray. */
export function endTone3000(ask: PreviewAsk, trial: unknown): void {
  ask("tray", { do: "end", trial });
}

/** Stops the existing block preview when the embedded TONE3000 view closes (or a preset/block/link change closes it). */
export function toneViewClosed(ask: PreviewAsk, wasOpen: boolean, open: boolean): void {
  if (wasOpen && !open) ask("tray", { do: "end" });
}
