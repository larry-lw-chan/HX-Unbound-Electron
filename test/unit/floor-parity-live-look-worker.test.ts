import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import type { LiveSessionService } from "../../src/domain/backend/live";
import type { ServerMessage } from "../../src/shared/protocol/messages";
import { createLiveLookWorker } from "../../src/main/workers/LiveLookWorker";

describe("liveLook worker wiring", () => {
  it("answers an enable ask with the capability reason and close returns to off", () => {
    const folder = mkdtempSync(join(tmpdir(), "hx-live-look-worker-"));
    const messages: ServerMessage[] = [];
    const session = { editor: { info: () => ({}) }, syncEpoch: "test" } as unknown as LiveSessionService;
    const worker = createLiveLookWorker(session, { resources: "", rendererRoot: "" }, {}, folder, false, (message) =>
      messages.push(message),
    );
    worker.handle({ what: "enable", record: { scene: "A" } });
    const enabled = messages.at(-1);
    expect(enabled).toMatchObject({ type: "liveLook", look: { status: "unavailable", bridge: "no-bridge-port" } });
    expect(enabled?.type === "liveLook" ? enabled.look.reason : "").toContain("bridge port");
    worker.handle({ what: "change", record: { scene: "B" } });
    worker.handle({ what: "close" });
    expect(messages.at(-1)).toMatchObject({ type: "liveLook", look: { status: "off" } });
    rmSync(folder, { recursive: true, force: true });
  });

  it("uses the worker-built look store rather than a renderer record", () => {
    const folder = mkdtempSync(join(tmpdir(), "hx-live-look-worker-"));
    const messages: ServerMessage[] = [];
    const session = { editor: { info: () => ({}) }, syncEpoch: "test" } as unknown as LiveSessionService;
    const worker = createLiveLookWorker(
      session,
      { resources: "", rendererRoot: "" },
      {},
      folder,
      false,
      (message) => messages.push(message),
      () => ({ record: { built: "here" }, storePath: "/tmp/unused-store.json", recordPath: "/tmp/unused-sent.json" }),
    );
    worker.handle({ what: "enable", record: { fromRenderer: true } });
    expect(messages.at(-1)).toMatchObject({ type: "liveLook", look: { record: { built: "here" } } });
    rmSync(folder, { recursive: true, force: true });
  });

  it("tells the player to send the look first when the store is not available", () => {
    const folder = mkdtempSync(join(tmpdir(), "hx-live-look-worker-"));
    const session = { editor: { info: () => ({}) }, syncEpoch: "test" } as unknown as LiveSessionService;
    const worker = createLiveLookWorker(
      session,
      { resources: "", rendererRoot: "" },
      {},
      folder,
      false,
      () => undefined,
      () => null,
    );
    expect(worker.handle({ what: "enable" })).toEqual([
      { type: "notice", text: "Send the look to the Floor first, then turn on live look." },
    ]);
    rmSync(folder, { recursive: true, force: true });
  });
});
