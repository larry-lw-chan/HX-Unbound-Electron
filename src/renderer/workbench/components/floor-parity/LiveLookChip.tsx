// The Workbench's live-look status chip: reading the Floor's look, on your Floor · saving, up to
// date, or the reason live look is unavailable. It shows nothing when live look is off.

import { liveLookChip } from "../../../../domain/backend/floorlook/liveLookState";
import type { LookState } from "../../../../shared/types/floorLookLive";

export interface LiveLookChipProps {
  /** The live look state the main service last sent. */
  look: LookState | null | undefined;
}

/** Renders the live-look status chip, or nothing when live look is off. */
export default function LiveLookChip({ look }: LiveLookChipProps) {
  const chip = liveLookChip(look);
  if (!chip) return null;
  return (
    <div className={`live-look-chip ${chip.tone}`} role="status" aria-live="polite">
      <i />
      <b>{chip.lead}</b>
      {chip.rest ? <span>{chip.rest}</span> : null}
    </div>
  );
}
