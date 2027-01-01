// Release feed parsing for Check for Updates: a GitHub releases answer becomes the one release text
// and its approved release-page links. Only GitHub pages under this project's releases are offered,
// and nothing is downloaded or installed.

import type { ReleaseInfo, ReleaseLink, UpdateCheckResult } from "../../../shared/types/updates";

/** The GitHub owner and project the release pages must belong to. */
const UPDATE_OWNER = "larry-lw-chan";
const UPDATE_PROJECT = "HX-Unbound-Electron";

/** A plain record, or null for anything else. */
function recordOf(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** True only for an https GitHub URL under this project's /releases path. */
export function approvedReleaseUrl(url: unknown, owner = UPDATE_OWNER, project = UPDATE_PROJECT): boolean {
  if (typeof url !== "string") return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.hostname !== "github.com") return false;
    const prefix = `/${owner}/${project}/releases`;
    return parsed.pathname === prefix || parsed.pathname.startsWith(`${prefix}/`);
  } catch {
    return false;
  }
}

/** The numeric parts of a version tag: `v1.2.3` becomes [1, 2, 3]. */
function versionParts(version: string): number[] {
  return version
    .replace(/^v/i, "")
    .split(/[.-]/)
    .map((part) => Number.parseInt(part, 10))
    .filter((part) => Number.isFinite(part));
}

/** Compares two version tags: negative when the first is older, zero when equal. */
export function compareVersions(left: string, right: string): number {
  const a = versionParts(left);
  const b = versionParts(right);
  const count = Math.max(a.length, b.length);
  for (let index = 0; index < count; index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/** Reads the newest published release from a GitHub releases answer; null when there is none. */
export function parseReleaseFeed(
  payload: unknown,
  options: { now: number; owner?: string; project?: string },
): ReleaseInfo | null {
  if (!Array.isArray(payload)) return null;
  for (const raw of payload) {
    const item = recordOf(raw);
    if (!item || item.draft === true || item.prerelease === true) continue;
    const tag = typeof item.tag_name === "string" ? item.tag_name.trim() : "";
    if (!tag) continue;
    const title = typeof item.name === "string" && item.name.length > 0 ? item.name : tag;
    const links: ReleaseLink[] = [];
    if (approvedReleaseUrl(item.html_url, options.owner, options.project)) {
      links.push({ label: title, url: item.html_url as string });
    }
    return {
      version: tag.replace(/^v/i, ""),
      title,
      body: typeof item.body === "string" ? item.body : "",
      links,
      checkedAt: options.now,
    };
  }
  return null;
}

/** Turns one parsed release into the honest answer the renderer shows. */
export function evaluateUpdate(release: ReleaseInfo | null, current: string): UpdateCheckResult {
  if (!release) {
    return { current, available: false, text: "No release was found for the update check.", detail: "", pages: [] };
  }
  if (compareVersions(release.version, current) <= 0) {
    return { current, available: false, text: `You have the latest version (${current}).`, detail: "", pages: [] };
  }
  return {
    current,
    available: true,
    text: `HX Edit Unbound ${release.version} is available (you have ${current}).`,
    detail: release.body,
    pages: release.links,
  };
}

/** The answer for a failed update check: the current version is stated and the failure is named. */
export function updateError(current: string, message: string): UpdateCheckResult {
  return { current, available: false, text: "", detail: "", pages: [], error: message };
}
