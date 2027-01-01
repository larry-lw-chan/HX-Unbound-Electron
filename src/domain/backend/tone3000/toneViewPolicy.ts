// Policy for the embedded TONE3000 view: where it may navigate and what window-open requests it may
// follow. Only TONE3000's own https pages (including its /callback path) are allowed; every other
// origin, scheme or page is refused with a reason.

import { isTone3000HttpsUrl } from "./urls";

export type ToneViewNavigation = { allowed: true } | { allowed: false; reason: string };

/** Whether the embedded view may navigate to or open a URL, with the refusal reason when not. */
export function toneViewNavigation(url: unknown): ToneViewNavigation {
  if (isTone3000HttpsUrl(url)) return { allowed: true };
  return { allowed: false, reason: "The TONE3000 view may only open TONE3000 pages." };
}
