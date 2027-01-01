// Renderer view models for the one-number capture layout: version names, state words and places of
// one amp number, the 128 choices of the number picker (free, this amp's own or held by another
// amp), the next free number, and which versions a send would still take.

import type { AmpNumber, AmpNumberState, AmpNumberVersion } from "../../../shared/types/floorCapture";
import type { CaptureKind } from "../../../shared/types/floorFirmware";
import { ampIdOfIdentity } from "../../../domain/backend/firmware/ampNumbers";

export const AMP_VERSION_ORDER: readonly CaptureKind[] = ["original", "light16", "light14", "pedal", "full"];

export const AMP_VERSION_NAMES: Record<CaptureKind, string> = {
  original: "A2 Lite",
  light16: "Lite 16",
  light14: "Lite 14",
  pedal: "Pedal",
  full: "Full",
};

export const AMP_STATE_WORDS: Record<AmpNumberState, string> = {
  onFloor: "On the Floor",
  missing: "Missing",
  toSend: "To send",
  madeAgain: "To send (made again)",
  damaged: "Damaged",
  foreign: "Another amp",
  unsupported: "Not supported",
};

export interface AmpVersionRow extends AmpNumberVersion {
  name: string;
  words: string;
}

/** The versions of one amp number in version order, each with its name, place and state words. */
export function ampVersionRows(amp: AmpNumber): AmpVersionRow[] {
  return AMP_VERSION_ORDER.flatMap((version) => {
    const found = amp.versions.find((item) => item.version === version);
    if (!found) return [];
    return [{ ...found, name: AMP_VERSION_NAMES[version], words: AMP_STATE_WORDS[found.state] }];
  });
}

/** The amp a library capture's identity belongs to, by its shared amplifier identity. */
export function ampOfCapture(amps: readonly AmpNumber[] | undefined, identity: string): AmpNumber | null {
  if (!amps?.length) return null;
  const id = ampIdOfIdentity(identity);
  return amps.find((amp) => amp.ampId === id) ?? null;
}

type AmpChoiceKind = "free" | "own" | "other";

export interface AmpNumberChoice {
  number: number;
  kind: AmpChoiceKind;
  words: string;
  state?: AmpNumberState;
}

/** The 128 numbers of the picker: free, this amp's own, or held by another amp. */
export function ampNumberChoices(amps: readonly AmpNumber[], own?: number): AmpNumberChoice[] {
  const byNumber = new Map(amps.map((amp) => [amp.number, amp]));
  return Array.from({ length: 128 }, (_, index) => ampNumberChoice(index + 1, byNumber.get(index + 1), own));
}

/** Labels one number for the picker from the amp that holds it, if any. */
function ampNumberChoice(number: number, amp: AmpNumber | undefined, own: number | undefined): AmpNumberChoice {
  if (amp && number === own) return { number, kind: "own", words: "This amp", state: amp.state };
  if (amp)
    return {
      number,
      kind: "other",
      words: amp.state === "damaged" ? "Damaged files" : "Another amp",
      state: amp.state,
    };
  return { number, kind: "free", words: "Free" };
}

/** The lowest number 1..128 that nothing holds, or null when every number is taken. */
export function nextFreeNumber(amps: readonly AmpNumber[]): number | null {
  const taken = new Set(amps.map((amp) => amp.number));
  for (let number = 1; number <= 128; number += 1) if (!taken.has(number)) return number;
  return null;
}

/** The versions a send would take to a number: those the amp does not already have on the Floor there. */
export function ampSendVersions(amp: AmpNumber | undefined, wanted: readonly CaptureKind[]): CaptureKind[] {
  if (!amp) return [...wanted];
  return wanted.filter((version) => !amp.versions.some((item) => item.version === version && item.state === "onFloor"));
}

/** The one-line state of an amp number, for its library row. */
export function ampNumberWords(amp: AmpNumber): string {
  const onFloor = amp.versions.filter((item) => item.state === "onFloor").length;
  if (amp.state === "unsupported") return AMP_STATE_WORDS.unsupported;
  if (amp.state === "foreign") return "Another amp is at this number";
  return `Number ${amp.number} · ${onFloor} of ${amp.versions.length} versions on the Floor`;
}

/** Moves the picked number by one keyboard press: arrows, Home and End; null for another key. */
export function pickerMove(picked: number, key: string): number | null {
  if (key === "ArrowDown" || key === "ArrowRight") return Math.min(picked + 1, 128);
  if (key === "ArrowUp" || key === "ArrowLeft") return Math.max(picked - 1, 1);
  if (key === "Home") return 1;
  if (key === "End") return 128;
  return null;
}

/** One key press in the number picker: digits type a number, other keys move the pick. */
export function pickerKey(picked: number, key: string, typed: string): { picked: number; typed: string } {
  if (key.length === 1 && key >= "0" && key <= "9") {
    const next = (typed + key).slice(-3);
    const value = Number(next);
    return { picked: value >= 1 && value <= 128 ? value : picked, typed: next };
  }
  return { picked: pickerMove(picked, key) ?? picked, typed: "" };
}

/** The warning sentence for the chosen number: own, another amp, or free. */
export function pickerWords(choice: AmpNumberChoice): string {
  if (choice.kind === "own") return `Number ${choice.number} is this amp's number.`;
  if (choice.kind === "other")
    return `Number ${choice.number} holds another amp. Its versions come off the Floor; it stays in your library.`;
  return `Number ${choice.number} is free.`;
}

/** The button words of the picker's send button for the chosen number. */
export function pickerSendLabel(choice: AmpNumberChoice): string {
  if (choice.kind === "other") return `Replace and send to number ${choice.number}`;
  return `Send to number ${choice.number}`;
}

/** The versions a send starts with ticked: what the amp still lacks on the Floor. */
export function pickerVersions(amp: AmpNumber): CaptureKind[] {
  return ampSendVersions(amp, AMP_VERSION_ORDER);
}
