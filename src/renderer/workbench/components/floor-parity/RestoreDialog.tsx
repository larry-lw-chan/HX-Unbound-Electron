// Restore preview dialog: choose the parts to restore and review every differing place/setting by name
// before confirming. Confirm/Cancel leave the actual write to the caller's restore action.

import { useState } from "react";

import type { RestorePart, RestoreUnit } from "../../../../domain/backend/floorplaces/restorePlan";

export interface RestorePreview {
  parts: RestorePart[];
  units: RestoreUnit[];
}

const PART_LABELS: Record<RestorePart, string> = {
  presets: "Presets with setlist names",
  irs: "IRs",
  settings: "Settings",
  favourites: "Favorites",
  setlistNames: "Setlist names",
  userDefaults: "Your model defaults",
};

/** The part checkboxes of the restore dialog. */
function PartChooser({
  parts,
  selected,
  toggle,
}: {
  parts: RestorePart[];
  selected: RestorePart[];
  toggle: (part: RestorePart) => void;
}) {
  return (
    <div className="restore-parts">
      {parts.map((part) => (
        <label key={part}>
          <input type="checkbox" checked={selected.includes(part)} onChange={() => toggle(part)} />
          {PART_LABELS[part]}
        </label>
      ))}
    </div>
  );
}

/** The differing units, by name, of the restore dialog. */
function RestoreUnitList({ units }: { units: RestoreUnit[] }) {
  return (
    <ul className="restore-units">
      {units.map((unit, index) => (
        <li key={`${unit.kind}-${index}`}>
          <b>{unit.name}</b> — {unit.state === "write" ? "will change" : unit.state}
          {unit.reason ? ` (${unit.reason})` : ""}
        </li>
      ))}
    </ul>
  );
}

/** Shows the restore parts and differing units; confirms only the chosen parts. */
export default function RestoreDialog({
  preview,
  onConfirm,
  onCancel,
}: {
  preview: RestorePreview;
  onConfirm: (parts: RestorePart[]) => void;
  onCancel: () => void;
}) {
  const [selected, setSelected] = useState<RestorePart[]>(preview.parts);
  const toggle = (part: RestorePart): void =>
    setSelected((current) => (current.includes(part) ? current.filter((item) => item !== part) : [...current, part]));
  const shown = preview.units.filter((unit) => unit.state !== "unchanged");
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Restore backup">
      <h3>Restore backup</h3>
      <PartChooser parts={preview.parts} selected={selected} toggle={toggle} />
      <RestoreUnitList units={shown} />
      <div className="btnrow">
        <button className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn" disabled={selected.length === 0} onClick={() => onConfirm(selected)}>
          Restore
        </button>
      </div>
    </div>
  );
}
