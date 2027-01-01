import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { LinkBridgeHost } from "../../src/main/services/floor/LinkBridgeHost";
import { LiveLookService, type LiveLookSession } from "../../src/main/services/floor/LiveLookService";
import { liveLookId, parseLiveLookEvent } from "../../src/domain/backend/floorlook/liveLookProtocol";
import type { LookState } from "../../src/shared/types/floorLookLive";

type FakeSession = LiveLookSession & { lines: string[]; starts: number; stops: number };

function fakeSession(): FakeSession {
  const session: FakeSession = {
    running: false,
    lines: [],
    starts: 0,
    stops: 0,
    start() {
      this.starts += 1;
      if (!this.running) this.running = true;
      return true;
    },
    send(line) {
      if (!this.running) return false;
      this.lines.push(line);
      return true;
    },
    stop() {
      this.stops += 1;
      this.running = false;
    },
  };
  return session;
}

function setup() {
  const folder = mkdtempSync(join(tmpdir(), "hx-live-look-"));
  const emitted: LookState[] = [];
  const host = new LinkBridgeHost();
  const session = fakeSession();
  const service = new LiveLookService({
    host,
    folder,
    createSession: () => session,
    emit: (message) => {
      if (message.type === "liveLook") emitted.push(message.look);
    },
  });
  return { service, session, host, emitted, folder };
}

describe("live look service", () => {
  it("refuses an unsupported Floor with its reason instead of faking live look", () => {
    const { service, emitted } = setup();
    expect(service.enable({ bridgePort: false, liveLook: true }, { scene: "A" })).toBe(false);
    expect(service.status()).toMatchObject({ status: "unavailable", bridge: "noBridgePort" });
    expect(service.status().reason).toContain("bridge");
    expect(emitted.at(-1)?.status).toBe("unavailable");
  });

  it("starts the worker when enabled, reads once and sends a look change at once", () => {
    const { service, session, emitted, folder } = setup();
    expect(service.enable({ bridgePort: true, liveLook: true }, { scene: "A" })).toBe(true);
    expect(session.starts).toBe(1);
    expect(emitted.at(-1)?.status).toBe("reading");
    const record = { scene: "B" };
    expect(service.change(record)).toBe(true);
    expect(service.status().status).toBe("onFloorSaving");
    const line = JSON.parse(session.lines.at(-1)!) as { do: string; look: string; input: string };
    expect(line.do).toBe("look");
    expect(line.look).toBe(liveLookId(record));
    expect(JSON.parse(readFileSync(line.input, "utf8"))).toEqual(record);
    expect(line.input.startsWith(folder)).toBe(true);
    rmSync(folder, { recursive: true, force: true });
  });

  it("follows the worker's state, live and saved events into the chip state", () => {
    const { service, session } = setup();
    service.enable({ bridgePort: true, liveLook: true }, { scene: "A" });
    service.event({ event: "state", ram: "live" });
    expect(service.status().status).toBe("upToDate");
    const record = { scene: "B" };
    service.change(record);
    const id = liveLookId(record);
    service.event({ event: "live", look: id, saving: true });
    expect(service.status().status).toBe("onFloorSaving");
    service.event({ event: "live", look: id, saving: false });
    expect(service.status()).toMatchObject({ status: "upToDate", live: record });
    service.change({ scene: "C" });
    service.event({ event: "saved", look: liveLookId({ scene: "C" }), saving: true });
    expect(service.status().status).toBe("onFloorSaving");
    service.event({ event: "saved", look: liveLookId({ scene: "C" }) });
    expect(service.status().status).toBe("upToDate");
    expect(session.running).toBe(true);
  });

  it("ignores an answer for an earlier look and reports failures and a lost link", () => {
    const { service } = setup();
    service.enable({ bridgePort: true, liveLook: true }, { scene: "A" });
    service.change({ scene: "B" });
    service.event({ event: "live", look: "old", saving: false });
    expect(service.status().status).toBe("onFloorSaving");
    service.event({ event: "error", why: "stale" });
    expect(service.status().status).toBe("reading");
    service.event({ event: "error", why: "save-failed", message: "Saving failed." });
    expect(service.status()).toMatchObject({ status: "unavailable", reason: "Saving failed." });
    service.event({ event: "gone" });
    expect(service.status()).toMatchObject({ status: "unavailable", bridge: "lost" });
  });

  it("closes with the saved look to restore and stops the worker", () => {
    const { service, session } = setup();
    service.enable({ bridgePort: true, liveLook: true }, { scene: "A" });
    service.event({ event: "state" });
    expect(service.close()).toBeNull();
    service.enable({ bridgePort: true, liveLook: true }, { scene: "A" });
    service.event({ event: "state" });
    service.change({ scene: "B" });
    expect(service.close()).toEqual({ scene: "A" });
    expect(session.stops).toBeGreaterThan(0);
    expect(service.status().status).toBe("off");
  });

  it("does not start a worker for a change when live look is off", () => {
    const { service, session } = setup();
    expect(service.change({ scene: "B" })).toBe(false);
    expect(session.starts).toBe(0);
  });

  it("parses the worker's JSON event lines and ignores anything else", () => {
    expect(parseLiveLookEvent('{"event":"state","ram":"live"}')).toMatchObject({ event: "state", ram: "live" });
    expect(parseLiveLookEvent("not json")).toBeNull();
    expect(parseLiveLookEvent('{"ram":"live"}')).toBeNull();
  });
});
