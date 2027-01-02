// Relays the pinned Floor tool's link-bridge socket to this app's shared USB link. The standalone
// editor's ToolPipe carries one transport frame per multiprocessing message on host ports 0x10F0-3
// to the bridge port 0x03F1; this is the same relay over the editor session that already owns USB.

import { unlinkSync } from "node:fs";
import { createServer, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { LiveEditor } from "../../../domain/backend/live";
import { concatBytes, uint32Le } from "../../../domain/backend/usb/binary";
import { parseMessages, padded, streamHeader, transportHeader } from "../../../domain/backend/usb/wire";
import type { TransportMessage } from "../../../domain/backend/usb/types";

const HOST_FIRST = 0x10f0;
const HOST_LAST = 0x10f3;
const BRIDGE_PORT = 0x03f1;
const MOST_MESSAGE = 1 << 20;

/** One image of a received transport message as the tool's bridge pipe expects it. */
function frameOf(message: TransportMessage): Uint8Array {
  const header = streamHeader(message.flags ?? 0, message.sequence, message.window);
  const body =
    message.type === 2
      ? concatBytes(uint32Le((message.mtu & 0xffff) << 16), header, message.data)
      : concatBytes(header, message.data);
  return padded(
    concatBytes(transportHeader(message.type, body.length, message.source, message.destination, message.version), body),
  );
}

/** A Unix socket (or Windows named pipe) that carries the tool's frames to the shared Floor link. */
export class LiveToolBridge {
  /** The socket name this bridge listens on, passed to the tool as HXU_LINK_PIPE. */
  readonly path =
    process.platform === "win32"
      ? `\\\\.\\pipe\\hxu-electron-${process.pid}`
      : join(tmpdir(), `hxu-electron-${process.pid}.sock`);
  private server: Server | null = null;
  private client: Socket | null = null;
  private buffer = Buffer.alloc(0);

  constructor(private readonly editor: LiveEditor) {
    editor.setBridgeSink?.((message) => this.fromFloor(message));
  }

  /** Whether the bridge socket has started accepting the tool. */
  get listening(): boolean {
    return this.server?.listening === true;
  }

  /** Starts the one bridge listener used for the session's tool. */
  start(): void {
    if (this.server) return;
    if (process.platform !== "win32") {
      try {
        unlinkSync(this.path);
      } catch {
        // No stale socket is the usual case.
      }
    }
    const server = createServer((socket) => this.accept(socket));
    server.on("error", () => undefined);
    server.listen(this.path);
    this.server = server;
  }

  /** Stops the listener and releases the session's bridge hook. */
  stop(): void {
    this.editor.setBridgeSink?.(null);
    this.client?.destroy();
    this.client = null;
    this.server?.close();
    this.server = null;
    if (process.platform !== "win32") {
      try {
        unlinkSync(this.path);
      } catch {
        // The listener may already have removed it.
      }
    }
  }

  /** Accepts one tool connection and reads multiprocessing's length-prefixed frames. */
  private accept(socket: Socket): void {
    this.client?.destroy();
    this.client = socket;
    this.buffer = Buffer.alloc(0);
    socket.on("data", (chunk) => this.receive(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    socket.on("close", () => {
      if (this.client === socket) this.client = null;
      this.buffer = Buffer.alloc(0);
    });
    socket.on("error", () => undefined);
  }

  /** Splits one socket chunk into its newline-free length-prefixed messages. */
  private receive(chunk: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    for (let frame = this.takeFrame(); frame; frame = this.takeFrame()) this.toFloor(frame);
  }

  /** Takes one whole multiprocessing message off the receive buffer, or null until more arrives. */
  private takeFrame(): Buffer | null {
    if (this.buffer.length < 4) return null;
    let length = this.buffer.readInt32BE(0);
    let at = 4;
    if (length === -1) {
      if (this.buffer.length < 12) return null;
      length = Number(this.buffer.readBigUInt64BE(4));
      at = 12;
    }
    if (length < 0 || length > MOST_MESSAGE) {
      this.client?.destroy();
      return null;
    }
    if (this.buffer.length < at + length) return null;
    const frame = this.buffer.subarray(at, at + length);
    this.buffer = this.buffer.subarray(at + length);
    return frame;
  }

  /** Forwards one tool frame to the shared link after checking the bridge addresses. */
  private toFloor(frame: Buffer): void {
    let parsed: TransportMessage[];
    try {
      parsed = parseMessages(new Uint8Array(frame));
    } catch {
      return;
    }
    const message = parsed[0];
    if (parsed.length !== 1 || !message || message.flags === null) return;
    if (message.source < HOST_FIRST || message.source > HOST_LAST || message.destination !== BRIDGE_PORT) return;
    try {
      this.editor.writeBridgeFrame?.(new Uint8Array(frame));
    } catch {
      // A link that went away is reported by the tool's own next request.
    }
  }

  /** Sends one Floor reply to the connected tool in multiprocessing's message framing. */
  private fromFloor(message: TransportMessage): void {
    const socket = this.client;
    if (!socket || socket.destroyed) return;
    const frame = frameOf(message);
    const header = Buffer.alloc(4);
    header.writeInt32BE(frame.length, 0);
    try {
      socket.write(Buffer.concat([header, Buffer.from(frame)]));
    } catch {
      socket.destroy();
    }
  }
}
