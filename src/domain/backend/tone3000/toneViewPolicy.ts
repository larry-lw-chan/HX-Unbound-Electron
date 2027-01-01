// Policy for the embedded TONE3000 view: where it may navigate and what window-open requests it may
// follow. Only TONE3000's own https pages (including its /callback path) are allowed; every other
// origin, scheme or page is refused with a reason.

import { isTone3000HttpsUrl } from "./urls";

export type ToneViewNavigation = { allowed: true } | { allowed: false; reason: string };

/** Whether the embedded view may navigate to or open a URL, with the refusal reason when not. */
export function toneViewNavigation(url: unknown, callback?: string | null): ToneViewNavigation {
  if (isTone3000HttpsUrl(url)) return { allowed: true };
  if (typeof url === "string" && callback && url === callback) return { allowed: true };
  return { allowed: false, reason: "The TONE3000 view may only open TONE3000 pages." };
}

/** The tone a callback URL names: only the callback this view was opened with picks a tone. */
export function toneViewPicked(url: unknown, callback: string | null): string | null {
  if (typeof url !== "string" || !callback || url !== callback) return null;
  const query = url.includes("?") ? (url.slice(url.indexOf("?") + 1).split("#")[0] ?? "") : "";
  for (const pair of query.split("&")) {
    const [key, value = ""] = pair.split("=");
    if (key !== "tone_id") continue;
    const id = decodeURIComponent(value);
    return /^[1-9][0-9]{0,17}$/.test(id) ? id : null;
  }
  return null;
}
