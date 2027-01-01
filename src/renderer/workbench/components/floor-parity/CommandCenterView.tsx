// Command Center view: the 24 assignment positions of a preset with their editable type, value, label
// and colour, the copy/paste controls, and the bulk copy-all / paste-all / clear-all / undo / redo / save
// actions. Kept presentational: the page passes the view and the action callbacks.

import type { CommandCenterPosition, CommandCenterView as CommandCenterModel } from "../../../../shared/types/floorAux";

/** Every action the Command Center view can send. */
interface CommandCenterActions {
  onEdit?: (field: "type" | "value" | "label" | "colour", source: number, value: unknown) => void;
  onCopy?: (source: number) => void;
  onPaste?: (source: number) => void;
  onCopyAll?: () => void;
  onPasteAll?: () => void;
  onClearAll?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onSave?: () => void;
}

export interface CommandCenterViewProps {
  view: CommandCenterModel;
  actions?: CommandCenterActions;
}

/** The shown name of one Command Center position. */
function positionName(position: CommandCenterPosition): string {
  return position.name ?? position.typeName ?? `Source ${position.index}`;
}

/** The colour picker of one Command Center position. */
function ColourSelect({
  position,
  colours,
  name,
  actions,
}: {
  position: CommandCenterPosition;
  colours: string[];
  name: string;
  actions?: CommandCenterActions;
}) {
  if (colours.length === 0) return null;
  return (
    <select
      className="cc-colour"
      aria-label={`${name} colour`}
      value={position.colour ?? ""}
      onChange={(event) => actions?.onEdit?.("colour", position.source, event.target.value)}
    >
      <option value="">Colour</option>
      {colours.map((colour) => (
        <option key={colour} value={colour}>
          {colour}
        </option>
      ))}
    </select>
  );
}

/** One of the label, type or value inputs of a Command Center position. */
function PositionInput({
  position,
  field,
  name,
  actions,
}: {
  position: CommandCenterPosition;
  field: "label" | "type" | "value";
  name: string;
  actions?: CommandCenterActions;
}) {
  const value = field === "label" ? (position.label ?? "") : field === "type" ? position.type : (position.value ?? "");
  return (
    <input
      className={`cc-${field}`}
      aria-label={`${name} ${field}`}
      type={field === "type" ? "number" : "text"}
      value={value}
      readOnly={field === "value" && position.readOnly === true}
      onChange={(event) =>
        actions?.onEdit?.(field, position.source, field === "type" ? Number(event.target.value) : event.target.value)
      }
    />
  );
}

/** The text and number fields of one Command Center position. */
function PositionFields({
  position,
  colours,
  actions,
}: {
  position: CommandCenterPosition;
  colours: string[];
  actions?: CommandCenterActions;
}) {
  const name = positionName(position);
  return (
    <>
      <span className="cc-name">{name}</span>
      <PositionInput position={position} field="label" name={name} actions={actions} />
      <PositionInput position={position} field="type" name={name} actions={actions} />
      <PositionInput position={position} field="value" name={name} actions={actions} />
      <ColourSelect position={position} colours={colours} name={name} actions={actions} />
    </>
  );
}

/** The copy and paste buttons of one position. */
function PositionButtons({ position, actions }: { position: CommandCenterPosition; actions?: CommandCenterActions }) {
  return (
    <>
      <button className="btn" onClick={() => actions?.onCopy?.(position.source)}>
        Copy
      </button>
      <button className="btn" onClick={() => actions?.onPaste?.(position.source)}>
        Paste
      </button>
    </>
  );
}

/** Renders the Command Center view for the current preset. */
export default function CommandCenterView({ view, actions }: CommandCenterViewProps) {
  return (
    <div className="command-center" aria-label="Command Center">
      <h3>Command Center{view.preset ? ` · ${view.preset}` : ""}</h3>
      <div className="command-center-toolbar">
        <button className="btn" onClick={() => actions?.onCopyAll?.()}>
          Copy All
        </button>
        <button className="btn" onClick={() => actions?.onPasteAll?.()} disabled={!view.copiedAll}>
          Paste All
        </button>
        <button className="btn" onClick={() => actions?.onClearAll?.()}>
          Clear All
        </button>
        <button className="btn" onClick={() => actions?.onUndo?.()}>
          Undo
        </button>
        <button className="btn" onClick={() => actions?.onRedo?.()}>
          Redo
        </button>
        <button className="btn" onClick={() => actions?.onSave?.()}>
          Save
        </button>
      </div>
      <ul className="command-center-positions">
        {view.sources.map((position) => (
          <li className="cc-row" key={position.index} data-source={position.source}>
            <PositionFields position={position} colours={view.colors} actions={actions} />
            <PositionButtons position={position} actions={actions} />
          </li>
        ))}
      </ul>
    </div>
  );
}
