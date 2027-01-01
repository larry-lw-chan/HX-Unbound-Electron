import { describe, expect, it } from "vitest";

import { toneViewNavigation } from "../../src/domain/backend/tone3000/toneViewPolicy";

describe("embedded TONE3000 view navigation policy", () => {
  it("allows TONE3000 pages and its callback path", () => {
    expect(toneViewNavigation("https://www.tone3000.com/tones/123")).toEqual({ allowed: true });
    expect(toneViewNavigation("https://tone3000.com/callback?code=abc&state=s")).toEqual({ allowed: true });
  });

  it("refuses other origins, other schemes and non-URLs with a stated reason", () => {
    for (const url of [
      "https://example.com/tones/123",
      "http://www.tone3000.com/tones/123",
      "javascript:alert(1)",
      "tone3000.com/tones/123",
      null,
    ]) {
      const decision = toneViewNavigation(url);
      expect(decision.allowed).toBe(false);
      if (!decision.allowed) expect(decision.reason).toContain("TONE3000");
    }
  });
});

import {
  ToneViewService,
  validToneViewBounds,
  type ToneViewChild,
  type ToneViewCreateOptions,
  type ToneViewFactory,
} from "../../src/main/services/ToneViewService";
import { toneViewPicked } from "../../src/domain/backend/tone3000/toneViewPolicy";
import type { ToneViewBounds } from "../../src/shared/types/floorLookLive";

const CALLBACK = "https://app.hx-unbound.test/tone-callback?state=s&tone_id=42";
const TONE = "https://www.tone3000.com/tones/123";

interface FakeChild extends ToneViewChild {
  loaded: string[];
  bounds: ToneViewBounds[];
  destroyed: number;
  guard: ((url: string) => boolean) | null;
  openGuard: ((url: string) => boolean) | null;
  navigate: (url: string) => void;
}

function fakeChild(): FakeChild {
  const child: FakeChild = {
    loaded: [],
    bounds: [],
    destroyed: 0,
    guard: null,
    openGuard: null,
    navigate: () => undefined,
    load(url) {
      this.loaded.push(url);
    },
    setBounds(bounds) {
      this.bounds.push(bounds);
    },
    destroy() {
      this.destroyed += 1;
    },
    setNavigationGuard(allowed) {
      this.guard = allowed;
    },
    onNavigated(listener) {
      this.navigate = listener;
    },
    setWindowOpenGuard(allowed) {
      this.openGuard = allowed;
    },
  };
  return child;
}

function setup() {
  const child = fakeChild();
  const created: ToneViewCreateOptions[] = [];
  const calls: string[] = [];
  const factory: ToneViewFactory = {
    create(options) {
      created.push(options);
      calls.push("create");
      return child;
    },
    attach() {
      calls.push("attach");
    },
    detach() {
      calls.push("detach");
    },
  };
  const picked: string[] = [];
  let previewStops = 0;
  const service = new ToneViewService({
    factory,
    onPicked: (toneId) => picked.push(toneId),
    onClose: () => {
      previewStops += 1;
    },
  });
  return { service, child, created, calls, picked, previewStops: () => previewStops };
}

describe("embedded TONE3000 view service", () => {
  it("opens only allowed TONE3000 pages or this visit's callback in a restricted child", () => {
    const { service, child, created, calls } = setup();
    expect(service.open("https://example.com/")).toBe(false);
    expect(service.open("javascript:alert(1)")).toBe(false);
    expect(created).toHaveLength(0);
    expect(service.open(TONE, CALLBACK)).toBe(true);
    expect(calls).toEqual(["create", "attach"]);
    expect(child.loaded).toEqual([TONE]);
    expect(created[0]).toEqual({
      partition: "tone3000",
      preload: null,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    });
    expect(service.state().open).toBe(true);
  });

  it("follows the reported bounds and ignores an unusable rectangle", () => {
    const { service, child } = setup();
    service.open(TONE, CALLBACK);
    service.setBounds({ x: 1.4, y: 2.6, width: 100, height: 200 });
    expect(child.bounds.at(-1)).toEqual({ x: 1, y: 3, width: 100, height: 200 });
    expect(service.state().bounds).toEqual({ x: 1, y: 3, width: 100, height: 200 });
    service.setBounds({ x: 0, y: 0, width: 0, height: 200 });
    expect(service.state().bounds).toBeNull();
    expect(child.bounds).toHaveLength(1);
    expect(validToneViewBounds(null)).toBe(false);
    expect(validToneViewBounds({ x: 0, y: 0, width: 10, height: 10 })).toBe(true);
  });

  it("guards navigation and window-open with TONE3000 plus the callback only", () => {
    const { service, child } = setup();
    service.open(TONE, CALLBACK);
    expect(child.guard?.(TONE)).toBe(true);
    expect(child.guard?.(CALLBACK)).toBe(true);
    expect(child.guard?.("file:///etc/passwd")).toBe(false);
    expect(child.openGuard?.("https://tone3000.com/tones/9")).toBe(true);
    expect(child.openGuard?.("https://example.com/")).toBe(false);
  });

  it("picks a tone only from the callback URL, never from another page", () => {
    const { service, child, picked } = setup();
    service.open(TONE, CALLBACK);
    child.navigate("https://www.tone3000.com/tones/7");
    expect(picked).toEqual([]);
    child.navigate("https://www.tone3000.com/callback?tone_id=42");
    expect(picked).toEqual([]);
    child.navigate(CALLBACK);
    expect(picked).toEqual(["42"]);
    expect(toneViewPicked(CALLBACK, CALLBACK)).toBe("42");
    expect(toneViewPicked(CALLBACK, null)).toBeNull();
    expect(toneViewPicked("https://www.tone3000.com/callback?tone_id=42", CALLBACK)).toBeNull();
  });

  it("closes the view and stops the preview on renderer close, preset/block change or link loss", () => {
    for (const close of ["rendererClosed", "presetChanged", "blockChanged", "linkLost"] as const) {
      const { service, child, previewStops, calls } = setup();
      service.open(TONE, CALLBACK);
      service[close]();
      expect(service.state().open).toBe(false);
      expect(child.destroyed).toBe(1);
      expect(calls).toContain("detach");
      expect(previewStops()).toBe(1);
    }
  });

  it("replaces an open view on a new visit and does not stop the preview on an empty close", () => {
    const { service, child, previewStops } = setup();
    service.open(TONE, CALLBACK);
    expect(service.open("https://tone3000.com/tones/9", CALLBACK)).toBe(true);
    expect(child.loaded).toEqual([TONE, "https://tone3000.com/tones/9"]);
    expect(child.destroyed).toBe(1);
    service.close();
    expect(child.destroyed).toBe(2);
    service.close();
    expect(child.destroyed).toBe(2);
    expect(previewStops()).toBe(2);
  });
});
