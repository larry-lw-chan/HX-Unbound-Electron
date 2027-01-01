// The one-number amp panel of the library capture detail: the amp's number, each version with its
// place and state, and the buttons that open the number picker or take the number off the Floor.

import type { AmpNumber } from "../../../../shared/types/floorCapture";
import { AMP_STATE_WORDS, ampVersionRows } from "../../services/AmpNumberView";

export interface AmpNumberPanelProps {
  amp: AmpNumber;
  /** Opens the number picker / send dialog. */
  onChooseNumber?: () => void;
  /** Starts taking the number off the Floor (the caller confirms). */
  onTakeOff?: () => void;
}

/** Renders one amp number with its versions, places and states. */
export default function AmpNumberPanel({ amp, onChooseNumber, onTakeOff }: AmpNumberPanelProps) {
  const rows = ampVersionRows(amp);
  return (
    <section className="amp-number" aria-label={`Amp number ${amp.number}`}>
      <h3>
        Number {amp.number}
        <span>{AMP_STATE_WORDS[amp.state]}</span>
      </h3>
      {rows.length ? (
        <ul className="amp-versions">
          {rows.map((row) => (
            <li key={row.version}>
              <b>{row.name}</b>
              <span>place {row.place}</span>
              <em>{row.words}</em>
            </li>
          ))}
        </ul>
      ) : (
        <p className="note2">No version of this amp is on this number yet.</p>
      )}
      <div className="btnrow">
        <button className="btn sm" onClick={onChooseNumber}>
          Send to number…
        </button>
        <button className="btn sm" onClick={onTakeOff}>
          Take off the Floor
        </button>
      </div>
    </section>
  );
}
