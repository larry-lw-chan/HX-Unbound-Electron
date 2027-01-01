import { describe, expect, it } from "vitest";

import { FloorJobIpcController } from "../../src/main/ipc/FloorJobIpcController";
import { IpcRouter } from "../../src/main/ipc/IpcRouter";
import { IPC_CHANNELS } from "../../src/shared/ipc/channels";

function controllerHarness() {
  const handlers = new Map<string, (event: { sender: unknown }, request: unknown) => unknown>();
  const mainContents = { id: "main" };
  const window = { isDestroyed: () => false, webContents: mainContents, send: () => undefined };
  const router = new IpcRouter({
    ipcMain: {
      handle: (channel: string, handler: (event: { sender: unknown }, request: unknown) => unknown) =>
        handlers.set(channel, handler),
    } as never,
    getMainWindow: () => window as never,
    getKeyWindow: () => null,
  });
  let stopped = 0;
  const controller = new FloorJobIpcController({
    getJobs: () => ({ stop: () => (stopped += 1) > 0 }) as never,
    resumeRestore: () => false,
  });
  router.register(controller);
  return { handler: handlers.get(IPC_CHANNELS.floorJob)!, mainContents, stopped: () => stopped };
}

describe("floor job IPC controller", () => {
  it("allows the Workbench to stop the running job", () => {
    const { handler, mainContents, stopped } = controllerHarness();
    expect(handler({ sender: mainContents }, { what: "stop" })).toBe(true);
    expect(stopped()).toBe(1);
  });

  it("refuses other windows, malformed requests and unknown actions", () => {
    const { handler, mainContents, stopped } = controllerHarness();
    expect(handler({ sender: { id: "other" } }, { what: "stop" })).toBe(false);
    expect(handler({ sender: mainContents }, null)).toBe(false);
    expect(handler({ sender: mainContents }, { what: "explode" })).toBe(false);
    expect(handler({ sender: mainContents }, { what: "resumeRestore" })).toBe(false);
    expect(stopped()).toBe(0);
  });
});
