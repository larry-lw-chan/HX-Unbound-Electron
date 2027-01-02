// Bridge spike: the bridge is gated on the firmware's own capability report and the hardware-lease
// hand-off releases the persistent worker before a lease (proved with the persistent worker child
// and a simulated link: start → read once → change → save → hand-off → release).
// Real-Floor result (documented, not hardware-verified here): a Floor/firmware reporting
// bridgePort and liveLook is required; without it enable() is unavailable with the reason and the
// Apply path still works.

import { EventEmitter } from "node:events";
import type { ChildProcess } from "node:child_process";
import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";

import { FloorLiveSession } from "../../src/main/services/floor/FloorLiveSession";
import { LinkBridgeHost } from "../../src/main/services/floor/LinkBridgeHost";

interface FakeChild extends EventEmitter {
  stdin: PassThrough;
  stdout: PassThrough;
  stderr: PassThrough;
  exitCode: number | null;
  killed: boolean;
  kill(): void;
}

function fakeChild(): FakeChild {
  const child = new EventEmitter() as FakeChild;
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.exitCode = null;
  child.killed = false;
  child.kill = () => {
    child.killed = true;
    child.exitCode = 1;
    child.emit("close", 1);
  };
  return child;
}

function tick(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

describe("link bridge host", () => {
  it("reports the bridge capability from the Floor and the held lease", () => {
    const host = new LinkBridgeHost();
    expect(host.capability({ bridgePort: false })).toBe("no-bridge-port");
    expect(host.capability({ bridgePort: true })).toBe("available");
    expect(host.canRun({ bridgePort: true, liveLook: true })).toBe(true);
    expect(host.canRun({ bridgePort: true, liveLook: false })).toBe(false);
    host.markLost();
    expect(host.capability({ bridgePort: true })).toBe("lost");
    expect(host.canRun({ bridgePort: true, liveLook: true })).toBe(false);
    host.markConnected();
    expect(host.capability({ bridgePort: true })).toBe("available");
  });

  it("releases the persistent session before a hardware lease and takes the bridge up afterwards", () => {
    const host = new LinkBridgeHost();
    const order: string[] = [];
    host.setSession({
      stop: () => {
        order.push("release");
      },
    });
    host.holdLease();
    order.push("lease");
    expect(order).toEqual(["release", "lease"]);
    expect(host.capability({ bridgePort: true })).toBe("busy");
    expect(host.holdCount).toBe(1);
    host.releaseLease();
    expect(host.capability({ bridgePort: true })).toBe("available");
    host.close();
  });

  it("keeps the worker's events, ask lines and quit in the persistent child", async () => {
    const child = fakeChild();
    const spawned: { command: string; args: string[]; env: NodeJS.ProcessEnv }[] = [];
    const events: unknown[] = [];
    const exits: boolean[] = [];
    const session = new FloorLiveSession({
      command: "python3",
      script: "/tools/floor_look.py",
      env: { PATH: "/usr/bin", HX_EDIT_RES: "drop-me" },
      onEvent: (event) => events.push(event),
      onExit: (gone) => exits.push(gone),
      spawnProcess: (command, args, env) => {
        spawned.push({ command, args, env });
        return child as unknown as ChildProcess;
      },
    });
    expect(session.start()).toBe(true);
    expect(spawned[0]?.command).toBe("python3");
    expect(spawned[0]?.args).toEqual(["/tools/floor_look.py", "live", "--json"]);
    expect(spawned[0]?.env.HX_EDIT_RES).toBeUndefined();
    expect(spawned[0]?.env.PYTHONIOENCODING).toBe("utf-8");
    expect(session.running).toBe(true);
    const asks: string[] = [];
    child.stdin.on("data", (chunk) => asks.push(String(chunk)));
    expect(session.send('{"do":"look","look":"abc","input":"/tmp/look.json"}\n')).toBe(true);
    await tick();
    expect(asks.join("")).toContain('"do":"look"');
    child.stdout.write('{"event":"state","ram":"live"}\n');
    child.stdout.write("not an event\n");
    child.stdout.write('{"event":"saved","look":"abc"}\n');
    await tick();
    expect(events).toEqual([
      { event: "state", ram: "live" },
      { event: "saved", look: "abc" },
    ]);
    session.stop();
    await tick();
    expect(asks.join("")).toContain('"do":"quit"');
    child.exitCode = 0;
    child.emit("close", 0);
    expect(exits).toEqual([false]);
    expect(session.running).toBe(false);
  });

  it("marks a worker that ended after its gone event as a lost link", async () => {
    const child = fakeChild();
    const exits: boolean[] = [];
    const session = new FloorLiveSession({
      command: "python3",
      script: "/tools/floor_look.py",
      onEvent: () => undefined,
      onExit: (gone) => exits.push(gone),
      spawnProcess: () => child as unknown as ChildProcess,
    });
    session.start();
    child.stdout.write('{"event":"gone"}\n');
    await tick();
    child.exitCode = 0;
    child.emit("close", 0);
    expect(exits).toEqual([true]);
  });

  it("passes the store file and last-sent record to the live tool", () => {
    const child = fakeChild();
    const spawned: string[][] = [];
    const session = new FloorLiveSession({
      command: "python3",
      script: "/tools/floor_look.py",
      storePath: "/tmp/floor-send.json",
      recordPath: "/tmp/floor-sent.json",
      onEvent: () => undefined,
      spawnProcess: (_command, args) => {
        spawned.push(args);
        return child as unknown as ChildProcess;
      },
    });
    expect(session.start()).toBe(true);
    expect(spawned).toEqual([
      ["/tools/floor_look.py", "live", "--input", "/tmp/floor-send.json", "--record", "/tmp/floor-sent.json", "--json"],
    ]);
  });
});
