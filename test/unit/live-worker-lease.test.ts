import { describe, expect, it, vi } from "vitest";

import { liveBootMessagesFor } from "../../src/main/workers/LiveWorkerBoot";
import { LiveSessionWorker } from "../../src/main/workers/LiveSessionWorker";

type Payload = { type?: string; payload?: unknown; ok?: boolean };

function response(value: unknown): Payload {
  const raw = value as { ok: boolean; payload?: unknown };
  if (!raw.ok) throw new Error("worker answered with a failure");
  return { ok: true, payload: raw.payload };
}

function fakeSession() {
  return {
    handle: vi.fn(() => [{ type: "notice", text: "edited" }]),
    pollMessages: vi.fn(() => [{ type: "notice", text: "session event" }]),
    dispose: vi.fn(),
  };
}

function leasedWorker() {
  const worker = new LiveSessionWorker();
  const session = fakeSession();
  const slots = { close: vi.fn(async (): Promise<void> => undefined), isHardwareBusy: vi.fn(() => false) };
  const bridge = { close: vi.fn() };
  const library = { attachSlots: vi.fn(), close: vi.fn(async () => undefined) };
  const tone = { close: vi.fn(async () => undefined) };
  const floor = { close: vi.fn(async () => undefined) };
  const start = vi.fn(async () => {
    const state = worker as unknown as { session: unknown; leaseState: string };
    state.session = session;
    state.leaseState = "held";
    return { folders: {}, boot: [{ type: "notice", text: "resumed" }] };
  });
  Object.assign(worker as object, {
    session,
    slots,
    bridge,
    library,
    tone,
    floor,
    startHardware: start,
  });
  return { worker, session, slots, bridge, library, tone, floor, start };
}

describe("LiveSessionWorker Floor lease", () => {
  it("drops the editor hardware, rejects editing and poll, and resumes after release", async () => {
    const { worker, session, slots, bridge, library, start } = leasedWorker();
    try {
      await (worker as unknown as { acquireFloor(): Promise<void> }).acquireFloor();
      expect((worker as unknown as { leaseState: string }).leaseState).toBe("released");
      expect(slots.close).toHaveBeenCalledTimes(1);
      expect(session.dispose).toHaveBeenCalledTimes(1);
      expect(bridge.close).toHaveBeenCalledTimes(1);
      expect(library.attachSlots).toHaveBeenCalledWith(null);
      const poll = response(await worker.answer({ id: 1, method: "ask", request: { name: "poll" } }));
      expect(poll.payload).toEqual([]);
      const edit = response(await worker.answer({ id: 2, method: "ask", request: { name: "select", value: "block" } }));
      expect(edit.payload).toEqual([
        { type: "notice", text: "The live session is busy with the Floor. Try again when it finishes." },
      ]);
      expect(session.handle).not.toHaveBeenCalled();
      (worker as unknown as { markToolRunning(): void }).markToolRunning();
      expect((worker as unknown as { leaseState: string }).leaseState).toBe("tool-running");
      await (worker as unknown as { releaseFloor(): Promise<void> }).releaseFloor();
      expect(start).toHaveBeenCalledTimes(1);
      expect((worker as unknown as { leaseState: string }).leaseState).toBe("held");
      const after = response(
        await worker.answer({ id: 3, method: "ask", request: { name: "select", value: "block" } }),
      );
      expect(after.payload).toEqual([{ type: "notice", text: "edited" }]);
      expect(session.handle).toHaveBeenCalledTimes(1);
      const resumed = response(await worker.answer({ id: 4, method: "ask", request: { name: "poll" } }));
      expect(resumed.payload).toEqual([
        { type: "notice", text: "session event" },
        { type: "notice", text: "resumed" },
      ]);
    } finally {
      await (worker as unknown as { close(): Promise<void> }).close();
    }
  });

  it("refuses a second hardware lease and does not reopen after close", async () => {
    const { worker, floor, start } = leasedWorker();
    await (worker as unknown as { acquireFloor(): Promise<void> }).acquireFloor();
    await expect((worker as unknown as { acquireFloor(): Promise<void> }).acquireFloor()).rejects.toThrow(
      "already using the USB link",
    );
    await (worker as unknown as { close(): Promise<void> }).close();
    await (worker as unknown as { releaseFloor(): Promise<void> }).releaseFloor();
    expect(floor.close).toHaveBeenCalled();
    expect(start).toHaveBeenCalledTimes(0);
  });

  it("reports releasing while the session closes and resuming while it reopens", async () => {
    const { worker, slots, start } = leasedWorker();
    let releaseClose: (() => void) | undefined;
    slots.close.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          releaseClose = resolve;
        }),
    );
    let releaseStart: (() => void) | undefined;
    start.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => {
        releaseStart = resolve;
      });
      const state = worker as unknown as { session: unknown; leaseState: string };
      state.session = fakeSession();
      state.leaseState = "held";
      return { folders: {}, boot: [] };
    });
    const acquiring = (worker as unknown as { acquireFloor(): Promise<void> }).acquireFloor();
    expect((worker as unknown as { leaseState: string }).leaseState).toBe("releasing");
    releaseClose?.();
    await acquiring;
    expect((worker as unknown as { leaseState: string }).leaseState).toBe("released");
    const releasing = (worker as unknown as { releaseFloor(): Promise<void> }).releaseFloor();
    expect((worker as unknown as { leaseState: string }).leaseState).toBe("resuming");
    releaseStart?.();
    await releasing;
    expect((worker as unknown as { leaseState: string }).leaseState).toBe("held");
    await (worker as unknown as { close(): Promise<void> }).close();
  });

  it("keeps a failed resume visible and retries it after a poll", async () => {
    const { worker, session, start } = leasedWorker();
    await (worker as unknown as { acquireFloor(): Promise<void> }).acquireFloor();
    let releaseStart: (() => void) | undefined;
    start.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => {
        releaseStart = resolve;
      });
      throw new Error("The Floor is gone.");
    });
    const releasing = (worker as unknown as { releaseFloor(): Promise<void> }).releaseFloor();
    await new Promise((resolve) => setTimeout(resolve, 0));
    releaseStart?.();
    await releasing;
    expect((worker as unknown as { leaseState: string }).leaseState).toBe("failed");
    const events = response(await worker.answer({ id: 9, method: "poll" }));
    expect(events.payload).toEqual(
      expect.arrayContaining([
        { type: "notice", text: "HX Edit could not reopen the live session: The Floor is gone." },
      ]),
    );
    start.mockImplementation(async () => {
      const state = worker as unknown as { session: unknown; leaseState: string };
      state.session = session;
      state.leaseState = "held";
      return { folders: {}, boot: [{ type: "notice", text: "retried" }] };
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect((worker as unknown as { leaseState: string }).leaseState).toBe("held");
    await (worker as unknown as { close(): Promise<void> }).close();
  });

  it("refuses the lease while a Level or optimizer job is active", async () => {
    const { worker, slots, start } = leasedWorker();
    slots.isHardwareBusy.mockReturnValue(true);
    await expect((worker as unknown as { acquireFloor(): Promise<void> }).acquireFloor()).rejects.toThrow(
      "Level or optimizer job is still running",
    );
    expect(slots.close).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
  });

  it("reconciles unit truth before the boot snapshot used for a visibility catch-up", () => {
    const worker = new LiveSessionWorker();
    const calls: string[] = [];
    const session = {
      reconcileFromUnit: vi.fn(() => {
        calls.push("reconcile");
        return [];
      }),
      bootMessages: vi.fn(() => {
        calls.push("boot");
        return [{ type: "notice", text: "unit state" }];
      }),
    };
    Object.assign(worker as object, { session, floor: null });
    const messages = liveBootMessagesFor(session as never, null);
    expect(calls).toEqual(["reconcile", "boot"]);
    expect(messages).toEqual([{ type: "notice", text: "unit state" }]);
  });
});
