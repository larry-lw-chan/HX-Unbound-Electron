// The rename dialog for a stored preset or a setlist: one name field with Rename and Cancel.

import { useState } from "react";

export interface RenameDialogProps {
  title: string;
  initial: string;
  onConfirm: (name: string) => void;
  onClose: () => void;
}

/** Renders one name field and gives the new name to the caller when confirmed. */
export default function RenameDialog({ title, initial, onConfirm, onClose }: RenameDialogProps) {
  const [name, setName] = useState(initial);
  const valid = name.trim().length > 0;
  return (
    <div className="rename-dialog" role="dialog" aria-label={title} style={{ padding: 10, display: "grid", gap: 6 }}>
      <h3>{title}</h3>
      <label>
        Name
        <input type="text" value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <div style={{ display: "flex", gap: 8 }}>
        <button className="btn" onClick={onClose}>
          Cancel
        </button>
        <button className="btn pri" disabled={!valid} onClick={() => valid && onConfirm(name.trim())}>
          Rename
        </button>
      </div>
    </div>
  );
}
