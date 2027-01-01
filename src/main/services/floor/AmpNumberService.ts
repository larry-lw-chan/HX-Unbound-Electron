// Amp number sends: decide which versions of one amp number are missing from the Floor and must be
// sent, skipping the versions already there, and report a partial send as such.
// Also decides whether a take-off, a change of number or a move may start: presets that use the
// number are named for confirmation, a preset playing it refuses the change, and no Floor link
// means nothing is queued for later.

import type { AmpNumber } from "../../../shared/types/floorCapture";
import type { CaptureKind } from "../../../shared/types/floorFirmware";

export interface AmpSendPlan {
  number: number;
  /** The versions to send now (the missing ones only). */
  send: CaptureKind[];
  /** The versions already on the Floor, skipped by this send. */
  skip: CaptureKind[];
  outcome: "sent" | "partial" | "unchanged" | "refused";
  detail?: string;
}

/** The versions the player wants that are not on the Floor: missing, damaged or never sent. */
export function missingAmpVersions(amp: AmpNumber, wanted: readonly CaptureKind[]): CaptureKind[] {
  return wanted.filter((version) => {
    const present = amp.versions.find((item) => item.version === version);
    return !present || present.state !== "onFloor";
  });
}

/** Plans a send-only-missing: versions already on the Floor are skipped and a partial send is named. */
export function planAmpSend(amp: AmpNumber, wanted: readonly CaptureKind[]): AmpSendPlan {
  if (amp.state === "unsupported" || amp.state === "foreign" || amp.state === "damaged") {
    return { number: amp.number, send: [], skip: [], outcome: "refused", detail: refusal(amp) };
  }
  const send = missingAmpVersions(amp, wanted);
  const skip = wanted.filter((version) => !send.includes(version));
  if (send.length === 0) return { number: amp.number, send, skip, outcome: "unchanged" };
  return { number: amp.number, send, skip, outcome: skip.length > 0 ? "partial" : "sent" };
}

/** Versions on the Floor the player did not ask for: they arrived later and are not sent again. */
export function lateAmpVersions(amp: AmpNumber, wanted: readonly CaptureKind[]): CaptureKind[] {
  return amp.versions
    .filter((item) => item.state === "onFloor" && !wanted.includes(item.version))
    .map((item) => item.version);
}

/** Why a number cannot take a send right now. */
function refusal(amp: AmpNumber): string {
  if (amp.state === "unsupported") return "This firmware has no capture version store.";
  if (amp.state === "damaged") return "The stored versions are damaged; replace the number first.";
  return "The number belongs to another amp.";
}

/** How one capture number is in use: the whole-library scan's users and the presets playing it. */
interface NumberInUse {
  /** Names of the stored presets that use the number. */
  users: readonly string[];
  /** Stored presets that could not be read; any one blocks a change. */
  blocked?: readonly string[];
  /** True when every stored preset was read; an incomplete check cannot name the users. */
  complete?: boolean;
  /** The loaded preset that plays the number, if any. */
  playing?: string;
  /** True when the preset being edited plays the number without having been saved. */
  editing?: boolean;
}

type NumberAction = "send" | "take-off" | "change-number";

/** A request to take versions off a number, change their number or send them to another number. */
export interface NumberChange {
  action: NumberAction;
  /** The number the change starts from: the amp's own number. */
  from: number;
  /** The number a send or a change-number goes to (equal to `from` for the amp's own number). */
  to: number;
  use?: NumberInUse;
  /** True after the player accepted the confirmation naming the users. */
  confirmed?: boolean;
  /** False when the Floor link is not available: nothing is queued in its place. */
  linked?: boolean;
}

export interface NumberChangeDecision {
  allowed: boolean;
  /** True when the player has to confirm the users named in `reason`. */
  needsConfirm: boolean;
  /** Names of the known presets that use the affected number. */
  users: string[];
  /** Refusal words, or the confirmation sentence naming the users. */
  reason?: string;
  /** A change never queues itself for later. */
  queued: false;
}

/** Decides whether a number change may start now: played presets refuse, users confirm, no link queues nothing. */
export function decideNumberChange(request: NumberChange): NumberChangeDecision {
  const users = [...new Set(request.use?.users ?? [])];
  const base = { users, queued: false as const };
  if (request.linked === false) return refusedChange(base, "The Floor link is not available. Nothing is queued.");
  const moves = request.action !== "send" || request.to !== request.from;
  if (!moves) return { ...base, allowed: true, needsConfirm: false };
  const refusalWords = playedRefusal(request.from, request.use) ?? unknownRefusal(request.from, request.use);
  if (refusalWords) return refusedChange(base, refusalWords);
  if (users.length === 0 || request.confirmed === true) return { ...base, allowed: true, needsConfirm: false };
  return {
    ...base,
    allowed: false,
    needsConfirm: true,
    reason: confirmNumberChange(request.action, request.from, users),
  };
}

/** Adds the refusal sentence to a decision that may not start. */
function refusedChange(base: { users: string[]; queued: false }, reason: string): NumberChangeDecision {
  return { ...base, allowed: false, needsConfirm: false, reason };
}

/** The words refusing a take-off or a move while a known preset plays the number. */
function playedRefusal(number: number, use: NumberInUse | undefined): string | null {
  if (use?.editing)
    return `The preset you're editing plays number ${number} (unsaved). Change or delete that block first.`;
  if (use?.playing)
    return `Number ${number} is played by ${use.playing}. Nothing was taken off: change those presets first, or pick them on the Floor.`;
  return null;
}

/** The words refusing a change when the whole-library scan could not answer. */
function unknownRefusal(number: number, use: NumberInUse | undefined): string | null {
  if (use?.blocked?.length)
    return `Could not tell whether ${use.blocked.join(", ")} plays number ${number}. Nothing was taken off.`;
  if (use?.complete === false) return `Could not tell whether a preset plays number ${number}. Nothing was taken off.`;
  return null;
}

/** The confirmation sentence naming the presets that use the number. */
function confirmNumberChange(action: NumberAction, number: number, users: readonly string[]): string {
  const names = users.slice(0, 3).join(", ") + (users.length > 3 ? ` and ${users.length - 3} more` : "");
  const verb =
    action === "take-off"
      ? "Take it off the Floor anyway?"
      : action === "send"
        ? "Move it anyway?"
        : "Change its number anyway?";
  return `Number ${number} is used by ${names}. ${verb}`;
}
