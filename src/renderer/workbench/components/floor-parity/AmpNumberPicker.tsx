// The number picker and send dialog of one amp: its 128 numbers with free / own / another-amp
// choices, the versions to send ticked, and the keyboard listbox (arrows, Home/End, digits,
// Enter, Escape). Sending is handed to the caller with the chosen number and ticked versions.

import { useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import type { AmpNumber } from "../../../../shared/types/floorCapture";
import type { CaptureKind } from "../../../../shared/types/floorFirmware";
import {
  AMP_STATE_WORDS,
  type AmpNumberChoice,
  AMP_VERSION_NAMES,
  AMP_VERSION_ORDER,
  ampNumberChoices,
  nextFreeNumber,
  pickerKey,
  pickerSendLabel,
  pickerVersions,
  pickerWords,
} from "../../services/AmpNumberView";

export interface AmpNumberPickerProps {
  /** Every amp number the Floor's list and library know, for the free / taken choices. */
  amps: readonly AmpNumber[];
  /** The amp being sent; its own number is the picker's first choice. */
  amp: AmpNumber;
  /** The amp's library name, shown in the dialog title. */
  name: string;
  /** Sends the picked versions to the picked number (the caller confirms a replacement first). */
  onSend: (number: number, versions: CaptureKind[]) => void;
  onClose: () => void;
}

/** One option of the number grid: its number and what holds it. */
function NumberOption({
  choice,
  picked,
  onPick,
}: {
  choice: AmpNumberChoice;
  picked: boolean;
  onPick: (number: number) => void;
}) {
  return (
    <div
      id={`amp-number-${choice.number}`}
      role="option"
      aria-selected={picked}
      className={`amp-number-option ${choice.kind}${picked ? " on" : ""}`}
      onClick={() => onPick(choice.number)}
    >
      <b>{choice.number}</b>
      <small>{choice.words}</small>
    </div>
  );
}

/** The number listbox: every number 1..128 with its state. */
function NumberGrid({
  choices,
  picked,
  onPick,
  onKeyDown,
}: {
  choices: readonly AmpNumberChoice[];
  picked: number;
  onPick: (number: number) => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
}) {
  return (
    <div
      className="amp-number-grid"
      role="listbox"
      aria-label="Number"
      aria-activedescendant={`amp-number-${picked}`}
      tabIndex={0}
      autoFocus
      onKeyDown={onKeyDown}
    >
      {choices.map((choice) => (
        <NumberOption key={choice.number} choice={choice} picked={choice.number === picked} onPick={onPick} />
      ))}
    </div>
  );
}

/** The ticks of the versions the send takes. Versions already on the Floor are shown, not ticked. */
function VersionTicks({
  amp,
  ticked,
  toggle,
}: {
  amp: AmpNumber;
  ticked: readonly CaptureKind[];
  toggle: (version: CaptureKind) => void;
}) {
  return (
    <div className="amp-pick-versions" role="group" aria-label="Versions to send">
      {AMP_VERSION_ORDER.map((version) => {
        const present = amp.versions.find((item) => item.version === version);
        const onFloor = present?.state === "onFloor";
        return (
          <label key={version} className={"ck" + (onFloor ? " no" : "")}>
            <input
              type="checkbox"
              checked={ticked.includes(version)}
              disabled={onFloor}
              onChange={() => toggle(version)}
            />
            <span>{AMP_VERSION_NAMES[version]}</span>
            <small>{onFloor ? "On the Floor" : present ? AMP_STATE_WORDS[present.state] : "Not made yet"}</small>
          </label>
        );
      })}
    </div>
  );
}

/** Renders the number picker and send dialog for one amp. */
export default function AmpNumberPicker({ amps, amp, name, onSend, onClose }: AmpNumberPickerProps) {
  const choices = ampNumberChoices(amps, amp.number);
  const [picked, setPicked] = useState(amp.number > 0 ? amp.number : (nextFreeNumber(amps) ?? 1));
  const [ticked, setTicked] = useState<CaptureKind[]>(() => pickerVersions(amp));
  const typed = useRef("");
  const choice = choices[picked - 1] ?? choices[0];
  if (!choice) return null;
  const toggle = (version: CaptureKind): void =>
    setTicked((current) =>
      current.includes(version) ? current.filter((item) => item !== version) : [...current, version],
    );
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === "Escape") return onClose();
    if (event.key === "Enter") return ticked.length > 0 ? onSend(picked, ticked) : undefined;
    const next = pickerKey(picked, event.key, typed.current);
    typed.current = next.typed;
    setPicked(next.picked);
  };
  return (
    <div className="modal amp-picker" role="dialog" aria-modal="true" aria-label="Send to number">
      <h3>Send “{name}” to a number</h3>
      <NumberGrid choices={choices} picked={picked} onPick={setPicked} onKeyDown={onKeyDown} />
      <p className="amp-pick-words">{pickerWords(choice)}</p>
      <VersionTicks amp={amp} ticked={ticked} toggle={toggle} />
      <div className="btnrow">
        <button className="btn" onClick={onClose}>
          Cancel
        </button>
        <button className="btn pri" disabled={ticked.length === 0} onClick={() => onSend(picked, ticked)}>
          {pickerSendLabel(choice)}
        </button>
      </div>
    </div>
  );
}
