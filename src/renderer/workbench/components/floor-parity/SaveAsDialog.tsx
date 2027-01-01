// The Save As dialog for the loaded preset: choose a setlist, a place number and the name the stored
// copy takes. Confirming sends the saveAs places ask with the preset the dialog was opened on.

import { useState } from "react";
import type { ReactNode } from "react";

import type { PresetIdentity } from "../../../../shared/types/floorPlaces";
import { useWorkbenchRuntime } from "../../WorkbenchContext";

export interface SaveAsDialogProps {
  /** The loaded preset as the dialog opened; the service refuses the save if it changed since. */
  seen: PresetIdentity;
  setlists: readonly { index: number; label: string }[];
  onClose: () => void;
}

/** One labelled field row of the dialog. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label>
      {label}
      {children}
    </label>
  );
}

/** The setlist choices of the Save As dialog. */
function SetlistOptions({ setlists }: { setlists: readonly { index: number; label: string }[] }) {
  return (
    <>
      {setlists.map((item) => (
        <option key={item.index} value={String(item.index)}>
          {item.label}
        </option>
      ))}
    </>
  );
}

/** The field state and validity of the Save As form. */
function saveAsForm(seen: PresetIdentity) {
  const [setlist, setSetlist] = useState(seen.setlist);
  const [number, setNumber] = useState(String(seen.number + 1));
  const [name, setName] = useState(seen.name);
  const slot = Number(number) - 1;
  const valid = name.trim().length > 0 && Number.isInteger(slot) && slot >= 0 && slot <= 127;
  return { setlist, setSetlist, number, setNumber, name, setName, slot, valid };
}

/** Renders the setlist, place and name fields of Save As and sends the saveAs ask. */
export default function SaveAsDialog({ seen, setlists, onClose }: SaveAsDialogProps) {
  const { ask } = useWorkbenchRuntime();
  const { setlist, setSetlist, number, setNumber, name, setName, slot, valid } = saveAsForm(seen);
  /** Sends the chosen place and name, then closes the dialog. */
  const submit = (): void => {
    if (!valid) return;
    ask("places", { what: "saveAs", setlist, number: slot, name: name.trim(), seen });
    onClose();
  };
  return (
    <div className="save-as" role="dialog" aria-label="Save As" style={{ padding: 10, display: "grid", gap: 6 }}>
      <h3>Save As</h3>
      <Row label="Setlist">
        <select value={String(setlist)} onChange={(event) => setSetlist(Number(event.target.value))}>
          <SetlistOptions setlists={setlists} />
        </select>
      </Row>
      <Row label="Place (1–128)">
        <input type="number" min={1} max={128} value={number} onChange={(event) => setNumber(event.target.value)} />
      </Row>
      <Row label="Name">
        <input type="text" value={name} onChange={(event) => setName(event.target.value)} />
      </Row>
      <div style={{ display: "flex", gap: 8 }}>
        <button className="btn" onClick={onClose}>
          Cancel
        </button>
        <button className="btn pri" disabled={!valid} onClick={submit}>
          Save
        </button>
      </div>
    </div>
  );
}
