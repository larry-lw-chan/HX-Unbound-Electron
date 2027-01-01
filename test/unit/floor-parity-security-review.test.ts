import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { UpdateService } from "../../src/main/services/UpdateService";
import { checkUpdatesAnswer } from "../../src/main/workers/LiveWorkerUpdates";
import { toneViewNavigation, toneViewPicked } from "../../src/domain/backend/tone3000/toneViewPolicy";

const PAGE = "https://github.com/larry-lw-chan/HX-Unbound-Electron/releases/tag/v1.3.0";

function jsonResponse(payload: unknown): Response {
  return { ok: true, status: 200, json: async () => payload } as unknown as Response;
}

describe("US8 security review", () => {
  it("UpdateService reads only the project's own https GitHub releases feed", async () => {
    const urls: string[] = [];
    const fetchImpl = (async (url: unknown) => {
      urls.push(String(url));
      return jsonResponse([]);
    }) as unknown as typeof fetch;
    await new UpdateService({ current: "1.0.0", fetchImpl }).check();
    expect(urls).toEqual(["https://api.github.com/repos/larry-lw-chan/HX-Unbound-Electron/releases?per_page=5"]);
  });

  it("does not open an unapproved update link, and opens an approved one through the browser", async () => {
    const opened: string[] = [];
    const browser = { open: async (url: string) => (opened.push(url), true), cancelPending: () => undefined };
    const refused = await checkUpdatesAnswer("1.0.0", browser, {
      what: "open",
      url: "https://github.com/someone/else/releases",
    });
    expect(opened).toEqual([]);
    expect(refused[0]).toMatchObject({ type: "notice" });
    const ok = await checkUpdatesAnswer("1.0.0", browser, { what: "open", url: PAGE });
    expect(opened).toEqual([PAGE]);
    expect(ok).toEqual([]);
    const http = await checkUpdatesAnswer("1.0.0", browser, {
      what: "open",
      url: "http://github.com/larry-lw-chan/HX-Unbound-Electron/releases/tag/v1.3.0",
    });
    expect(http[0]).toMatchObject({ type: "notice" });
  });

  it("keeps the tone-view request surface narrow: strings, numbers and the four actions only", () => {
    const source = readFileSync("src/shared/ipc/contracts.ts", "utf8");
    const start = source.indexOf("export type ToneViewRequest");
    const block = source.slice(start, source.indexOf("export interface ToneViewReply", start));
    for (const word of ['what: "open"', 'what: "bounds"', 'what: "state"', 'what: "close"'])
      expect(block).toContain(word);
    expect(block).not.toContain("Uint8Array");
    expect(block).not.toContain("any");
    expect(block).not.toContain("unknown");
    const channels = readFileSync("src/shared/ipc/channels.ts", "utf8");
    expect(channels).toContain('toneView: "hx:tone-view"');
    const preload = readFileSync("src/preload/preload.ts", "utf8");
    expect(preload).toContain("toneView(request: ToneViewRequest)");
    expect(preload).not.toContain('contextBridge.exposeInMainWorld("hxApi", ipcRenderer');
  });

  it("the tone view's allowed origins stay TONE3000's https pages or the visit's callback", () => {
    expect(toneViewNavigation("https://www.tone3000.com/tones/1", "hxapp://callback").allowed).toBe(true);
    expect(toneViewNavigation("https://example.com/", "hxapp://callback").allowed).toBe(false);
    expect(toneViewNavigation("hxapp://callback", "hxapp://callback").allowed).toBe(true);
    expect(toneViewNavigation("hxapp://other", "hxapp://callback").allowed).toBe(false);
    expect(toneViewPicked("hxapp://callback?tone_id=5", null)).toBeNull();
  });
});
