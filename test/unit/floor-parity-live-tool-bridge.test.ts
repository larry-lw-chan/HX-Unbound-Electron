import { createConnection } from "node:net";

import { afterEach, describe, expect, it } from "vitest";

import type { LiveEditor } from "../../src/domain/backend/live";
import { concatBytes, uint32Le } from "../../src/domain/backend/usb/binary";
import { F_DATA } from "../../src/domain/backend/usb/constants";
import { parseMessages, padded, streamHeader, transportHeader } from "../../src/domain/backend/usb/wire";
import type { TransportMessage } from "../../src/domain/backend/usb/types";
import { LiveToolBridge } from "../../src/main/services/floor/LiveToolBridge";

const bridges: LiveToolBridge[] = [];

afterEach(() => {
  for (const bridge of bridges.splice(0)) bridge.stop();
});

function toolFrame(data: Uint8Array): Uint8Array {
  const body = concatBytes(streamHeader(F_DATA, 7, 128), data);
  return padded(concatBytes(transportHeader(1, body.length, 0x10f0, 0x03f1), body));
}

function replyFrame(data: Uint8Array): Uint8Array {
  const body = concatBytes(streamHeader(F_DATA, 7, 128), data);
  return padded(concatBytes(transportHeader(1, body.length, 0x03f1, 0x10f0), body));
}

/** Waits for one socket chunk and strips multiprocessing's length prefix. */
function waitForMessage(socket: ReturnType<typeof createConnection>): Promise<Uint8Array> {
  return new Promise((resolve) => {
    let held = Buffer.alloc(0);
    socket.on("data", (chunk: Buffer) => {
      held = Buffer.concat([held, chunk]);
      if (held.length < 4) return;
      const size = held.readInt32BE(0);
      if (held.length < 4 + size) return;
      resolve(new Uint8Array(held.subarray(4, 4 + size)));
    });
  });
}

describe("live look tool bridge", () => {
  it("relays one length-prefixed tool frame to the shared link and returns a Floor reply", async () => {
    const written: Uint8Array[] = [];
    const hooks: { sink: ((message: TransportMessage) => void) | null } = { sink: null };
    const editor = {
      setBridgeSink: (next: ((message: TransportMessage) => void) | null) => {
        hooks.sink = next;
      },
      writeBridgeFrame: (data: Uint8Array) => {
        written.push(data);
      },
    } as unknown as LiveEditor;
    const bridge = new LiveToolBridge(editor);
    bridges.push(bridge);
    bridge.start();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(bridge.listening).toBe(true);
    const socket = createConnection(bridge.path);
    await new Promise((resolve) => socket.once("connect", resolve));
    const sent = toolFrame(new TextEncoder().encode("tool request"));
    const head = Buffer.alloc(4);
    head.writeInt32BE(sent.length, 0);
    socket.write(Buffer.concat([head, Buffer.from(sent)]));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(written).toHaveLength(1);
    expect(Array.from(written[0]!)).toEqual(Array.from(sent));

    const reply = replyFrame(new TextEncoder().encode("floor reply"));
    const replyMessage: TransportMessage = {
      type: 1,
      version: 2,
      source: 0x03f1,
      destination: 0x10f0,
      flags: F_DATA,
      sequence: 7,
      window: 128,
      data: new TextEncoder().encode("floor reply"),
      mtu: 0,
    };
    const received = waitForMessage(socket);
    hooks.sink?.(replyMessage);
    expect(Array.from(await received)).toEqual(Array.from(reply));
    socket.destroy();
  });

  it("ignores a socket message that is not a tool bridge frame", async () => {
    const written: Uint8Array[] = [];
    const editor = {
      setBridgeSink: () => undefined,
      writeBridgeFrame: (data: Uint8Array) => written.push(data),
    } as unknown as LiveEditor;
    const bridge = new LiveToolBridge(editor);
    bridges.push(bridge);
    bridge.start();
    await new Promise((resolve) => setTimeout(resolve, 30));
    const socket = createConnection(bridge.path);
    await new Promise((resolve) => socket.once("connect", resolve));
    const body = concatBytes(streamHeader(F_DATA, 1, 10), new Uint8Array([1, 2]));
    const wrong = padded(concatBytes(transportHeader(1, body.length, 0x10f0, 0x03ed), body));
    const head = Buffer.alloc(4);
    head.writeInt32BE(wrong.length, 0);
    socket.write(Buffer.concat([head, Buffer.from(wrong)]));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(written).toEqual([]);
    socket.destroy();
  });
});
