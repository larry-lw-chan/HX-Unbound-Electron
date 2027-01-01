import { describe, expect, it, vi } from "vitest";

import { checkUpdatesAnswer } from "../../src/main/workers/LiveWorkerUpdates";

import {
  approvedReleaseUrl,
  compareVersions,
  evaluateUpdate,
  parseReleaseFeed,
} from "../../src/domain/backend/updates/releaseFeed";
import { UpdateService } from "../../src/main/services/UpdateService";

const page = "https://github.com/larry-lw-chan/HX-Unbound-Electron/releases/tag/v1.3.0";

const release = {
  tag_name: "v1.3.0",
  name: "HX Edit Unbound 1.3.0",
  body: "Release notes",
  html_url: page,
  draft: false,
  prerelease: false,
};

function response(payload: unknown, ok = true, status = 200): Response {
  return { ok, status, json: async () => payload } as unknown as Response;
}

describe("release feed parsing", () => {
  it("offers only approved GitHub release pages", () => {
    expect(approvedReleaseUrl(page)).toBe(true);
    expect(approvedReleaseUrl("https://github.com/larry-lw-chan/HX-Unbound-Electron/releases")).toBe(true);
    expect(approvedReleaseUrl("http://github.com/larry-lw-chan/HX-Unbound-Electron/releases/tag/v1.3.0")).toBe(false);
    expect(approvedReleaseUrl("https://github.com/someone/else/releases/tag/v1.3.0")).toBe(false);
    expect(approvedReleaseUrl("https://github.com/larry-lw-chan/HX-Unbound-Electron/issues/1")).toBe(false);
    expect(approvedReleaseUrl("https://github.com.evil.test/releases")).toBe(false);
    expect(approvedReleaseUrl("not a url")).toBe(false);
  });

  it("reads the newest published release and skips drafts and pre-releases", () => {
    const payload = [
      { ...release, tag_name: "v2.0.0", draft: true },
      { ...release, tag_name: "v1.9.0", prerelease: true },
      release,
    ];
    const parsed = parseReleaseFeed(payload, { now: 1234 });
    expect(parsed).toMatchObject({ version: "1.3.0", title: "HX Edit Unbound 1.3.0", body: "Release notes" });
    expect(parsed?.checkedAt).toBe(1234);
    expect(parsed?.links).toEqual([{ label: "HX Edit Unbound 1.3.0", url: page }]);
    expect(parseReleaseFeed([], { now: 1 })).toBeNull();
    expect(parseReleaseFeed("nope", { now: 1 })).toBeNull();
  });

  it("compares versions and reports whether a newer release exists", () => {
    expect(compareVersions("v1.3.0", "1.2.9")).toBeGreaterThan(0);
    expect(compareVersions("1.2.0", "v1.2.0")).toBe(0);
    expect(compareVersions("1.2.0", "1.2.1")).toBeLessThan(0);

    const parsed = parseReleaseFeed([release], { now: 1 })!;
    const newer = evaluateUpdate(parsed, "1.2.0");
    expect(newer.available).toBe(true);
    expect(newer.text).toContain("1.3.0");
    expect(newer.detail).toBe("Release notes");
    expect(newer.pages).toHaveLength(1);

    const current = evaluateUpdate(parsed, "1.3.0");
    expect(current.available).toBe(false);
    expect(current.text).toContain("latest");
    expect(current.pages).toEqual([]);
  });
});

describe("update service", () => {
  it("fetches the release feed once and returns the parsed result", async () => {
    const calls: string[] = [];
    const fetchImpl = (async (url: string) => {
      calls.push(url);
      return response([release]);
    }) as unknown as typeof fetch;
    const service = new UpdateService({ current: "1.2.0", fetchImpl, now: () => 77 });
    const result = await service.check();
    expect(result.available).toBe(true);
    expect(result.text).toContain("1.3.0");
    expect(result.pages[0]?.url).toBe(page);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("/releases");
  });

  it("reports a failed check honestly without throwing", async () => {
    const failed = new UpdateService({
      current: "1.2.0",
      fetchImpl: (async () => response({}, false, 503)) as unknown as typeof fetch,
    });
    const status = await failed.check();
    expect(status.available).toBe(false);
    expect(status.error).toContain("503");

    const offline = new UpdateService({
      current: "1.2.0",
      fetchImpl: (async () => {
        throw new Error("getaddrinfo ENOTFOUND");
      }) as unknown as typeof fetch,
    });
    const result = await offline.check();
    expect(result.current).toBe("1.2.0");
    expect(result.available).toBe(false);
    expect(result.error).toContain("ENOTFOUND");
  });
});

describe("update worker release-page allowlist", () => {
  it("opens an approved GitHub release page in the player's browser only", async () => {
    const open = vi.fn(async () => true);
    const browser = { open, cancelPending: vi.fn() };
    const approved = await checkUpdatesAnswer("1.0.0", browser, {
      what: "open",
      url: "https://github.com/larry-lw-chan/HX-Unbound-Electron/releases/tag/v1.2.0",
    });
    expect(approved).toEqual([]);
    expect(open).toHaveBeenCalledTimes(1);
    const refused = await checkUpdatesAnswer("1.0.0", browser, {
      what: "open",
      url: "https://example.com/releases/tag/v1.2.0",
    });
    expect(refused[0]).toMatchObject({ type: "notice" });
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("says so when no browser is available to open the release page", async () => {
    const messages = await checkUpdatesAnswer("1.0.0", undefined, {
      what: "open",
      url: "https://github.com/larry-lw-chan/HX-Unbound-Electron/releases/tag/v1.2.0",
    });
    expect(messages[0]).toMatchObject({ type: "notice" });
  });
});
