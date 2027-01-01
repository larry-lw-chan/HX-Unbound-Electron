// Amp number sends: decide which versions of one amp number are missing from the Floor and must be
// sent, skipping the versions already there, and report a partial send as such.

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
