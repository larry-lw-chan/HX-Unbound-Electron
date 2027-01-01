// Confirmation dialogs of the one-number capture layout: the presets using a number before a
// take-off or a change of number, the amp being replaced at the chosen number, and the refusal
// notice when a known preset plays the number or the whole-library check could not answer.

export interface AmpReplaceDialogProps {
  /** The number the amp is sent to. */
  number: number;
  /** The library name of the amp being sent. */
  name: string;
  /** The name of the capture or amp already at the number; absent when only damaged files are there. */
  replaces?: string | null;
  /** Stored presets that play the number. */
  users: readonly string[];
  onConfirm: () => void;
  onCancel: () => void;
}

export interface AmpUsersDialogProps {
  action: "take-off" | "change-number";
  number: number;
  /** Names of the stored presets that use the number. */
  users: readonly string[];
  /** The sentence from the number-change decision naming the users. */
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export interface AmpRefusalDialogProps {
  number: number;
  /** Why the change was refused: a preset playing it, or an unreadable scan. */
  reason: string;
  onClose: () => void;
}

/** The sentence naming the presets that play a number, as the send dialog says it. */
export function ampUsersSentence(users: readonly string[], number: number, name: string): string {
  if (users.length === 0) return `No stored preset plays number ${number}.`;
  const shown = users.slice(0, 3).join(", ") + (users.length > 3 ? ` and ${users.length - 3} more` : "");
  const count = users.length === 1 ? "1 preset plays" : `${users.length} presets play`;
  const what = users.length === 1 ? "it will play" : "they will play";
  return `${count} number ${number} (${shown}): ${what} ${name}.`;
}

/** Replaces another amp at the chosen number: names it and the presets that play the number. */
export function AmpReplaceDialog({ number, name, replaces, users, onConfirm, onCancel }: AmpReplaceDialogProps) {
  return (
    <div
      className="modal amp-replace-dialog"
      role="dialog"
      aria-modal="true"
      aria-label={`Replace at number ${number}`}
    >
      <h3>Replace and send to number {number}</h3>
      <p>
        <b>
          Replaces {replaces || "the capture"} at number {number}
        </b>
      </p>
      <p>Its versions come off the Floor; it stays in your library.</p>
      <p>{ampUsersSentence(users, number, name)}</p>
      <div className="btnrow">
        <button className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn pri" onClick={onConfirm}>
          Replace and send to number {number}
        </button>
      </div>
    </div>
  );
}

/** Confirms taking a number off or changing its number when stored presets use it. */
export function AmpUsersDialog({ action, number, users, message, onConfirm, onCancel }: AmpUsersDialogProps) {
  const heading = action === "take-off" ? "Take off the Floor" : "Change number";
  const go = action === "take-off" ? "Take it off anyway" : "Change number anyway";
  return (
    <div className="modal amp-users-dialog" role="dialog" aria-modal="true" aria-label={heading}>
      <h3>{heading}</h3>
      <p>{message}</p>
      {users.length > 0 ? (
        <ul className="amp-users">
          {users.map((user) => (
            <li key={user}>{user}</li>
          ))}
        </ul>
      ) : null}
      <p className="note2">
        Those presets keep the number they saved; a block on number {number} will find another amp.
      </p>
      <div className="btnrow">
        <button className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn pri" onClick={onConfirm}>
          {go}
        </button>
      </div>
    </div>
  );
}

/** Shows why a number change was refused and offers only Close. */
export function AmpRefusalDialog({ number, reason, onClose }: AmpRefusalDialogProps) {
  return (
    <div
      className="modal amp-refusal-dialog"
      role="alertdialog"
      aria-modal="true"
      aria-label={`Number ${number} not changed`}
    >
      <h3>Number {number} not changed</h3>
      <p>{reason}</p>
      <div className="btnrow">
        <button className="btn" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
