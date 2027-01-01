// Shows the latest stored-place answer: a replace confirmation with its Go/Cancel buttons, the
// outcome of an operation, or the refusal reason. It answers through the same places ask.

import { useWorkbenchRuntime, useWorkbenchStore } from "../../WorkbenchContext";

/** Renders one places answer: confirmation, outcome or refusal. */
export default function PlaceNotice() {
  const { ask } = useWorkbenchRuntime();
  const places = useWorkbenchStore((state) => state.server.places ?? null);
  if (!places) return null;
  if (places.what === "ask") {
    return (
      <div className="place-notice place-ask" role="alertdialog" aria-live="polite" style={{ padding: "4px 10px" }}>
        <strong>{places.title}</strong>
        <ul>
          {places.lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <button className="btn pri" onClick={() => ask("places", { what: "go", ticket: places.ticket })}>
          {places.button}
        </button>
        <button className="btn" onClick={() => ask("places", { what: "cancel" })}>
          Cancel
        </button>
      </div>
    );
  }
  if (places.what === "progress") return <div className="place-notice">{`${places.done} of ${places.of}`}</div>;
  if (places.what === "done" || places.what === "no") {
    return (
      <div className={places.what === "no" ? "place-notice place-no" : "place-notice"} role="status" aria-live="polite">
        {places.text}
      </div>
    );
  }
  return null;
}
