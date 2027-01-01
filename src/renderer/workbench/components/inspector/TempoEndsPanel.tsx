// The inspector's tempo destination and preset ends: where the tempo is kept (each snapshot, the
// preset or Global) and the preset's own input/output ends. Each change is written into the
// preset's edit buffer as one undoable step; Save keeps it.

import type { PresetEnds } from "../../../../shared/types/floorAux";
import { useOptionalWorkbenchStore } from "../../WorkbenchContext";

export interface TempoEndsPanelProps {
  ask: (name: string, value?: unknown) => void;
  ends?: PresetEnds | null;
  tempoDestination?: "snapshot" | "preset" | "global" | null;
}

const TEMPO_DESTINATIONS: readonly { value: "snapshot" | "preset" | "global"; label: string }[] = [
  { value: "snapshot", label: "Each snapshot" },
  { value: "preset", label: "This preset" },
  { value: "global", label: "Global" },
];

type EndFieldName = "inputZ" | "inputPad" | "powercab" | "dt";

const END_FIELDS: readonly { field: EndFieldName; label: string }[] = [
  { field: "inputZ", label: "Input impedance" },
  { field: "inputPad", label: "Input pad" },
  { field: "powercab", label: "Powercab" },
  { field: "dt", label: "DT" },
];

/** One numeric preset end input. */
function EndField({
  label,
  field,
  value,
  ask,
}: {
  label: string;
  field: EndFieldName;
  value: number | null | undefined;
  ask: TempoEndsPanelProps["ask"];
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        aria-label={label}
        value={value ?? ""}
        onChange={(event) => {
          const next = Number(event.target.value);
          if (Number.isFinite(next)) ask("ends", { what: "set", field, value: next });
        }}
      />
    </label>
  );
}

/** The tempo destination select with its read button. */
function TempoDestinationField({
  destination,
  ask,
}: {
  destination: "snapshot" | "preset" | "global" | null;
  ask: TempoEndsPanelProps["ask"];
}) {
  return (
    <label>
      Tempo destination
      <select
        aria-label="Tempo destination"
        value={destination ?? ""}
        onChange={(event) => ask("tempoDestination", { what: "set", value: event.target.value })}
      >
        {destination === null ? <option value="">Not set</option> : null}
        {TEMPO_DESTINATIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <button className="btn sm" onClick={() => ask("tempoDestination", { what: "read" })}>
        Read
      </button>
    </label>
  );
}

/** Renders the tempo destination and the preset's own ends inputs. */
export default function TempoEndsPanel({ ask, ends, tempoDestination }: TempoEndsPanelProps) {
  const storedEnds = useOptionalWorkbenchStore((state) => state.server.ends ?? null);
  const storedTempo = useOptionalWorkbenchStore((state) => state.server.tempoDestination ?? null);
  const value = ends ?? storedEnds ?? null;
  const destination = tempoDestination ?? storedTempo ?? null;
  return (
    <section className="tempo-ends" aria-label="Tempo and preset ends">
      <h4>Tempo and preset ends</h4>
      <TempoDestinationField destination={destination} ask={ask} />
      <div className="btnrow">
        <button className="btn sm" onClick={() => ask("ends", { what: "read" })}>
          Read the preset’s ends
        </button>
      </div>
      {value ? (
        <div className="ends-fields">
          {END_FIELDS.map(({ field, label }) => (
            <EndField key={field} label={label} field={field} value={value[field]} ask={ask} />
          ))}
        </div>
      ) : null}
      <p className="note2">Each change is one undo step in the preset; Save the preset to keep it.</p>
    </section>
  );
}
