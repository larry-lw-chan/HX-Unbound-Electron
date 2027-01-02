// One MessagePort stream and the USB port that owns the open streams and their heartbeats.

import { concatBytes, nowSeconds, sleepSeconds, uint32Le } from "./binary";
import { F_DATA, F_FIN, F_HB, F_HBREQ, F_SYN, F_WIN, HB_INTERVAL, RX_BUF } from "./constants";
import { ProtocolError } from "./errors";
import { padded, parseMessages, streamHeader, transportHeader } from "./wire";
import type { StreamPort, UsbLinkLike } from "./transport";
import type { TransportMessage, UsbTrace } from "./types";

export class Stream {
  txSequence = 1;
  rxSequence: number | null = null;
  consumed = 0;
  sent = 0;
  peerWindow = 0;
  peerMtu = 0;
  rx: Uint8Array = new Uint8Array(0);
  readonly heartbeat: boolean;
  lastTx = nowSeconds();

  /** Initializes the Stream instance and its dependencies. */
  constructor(
    readonly port: StreamPort,
    readonly local: number,
    readonly remote: number,
    heartbeat = true,
  ) {
    this.heartbeat = heartbeat;
  }

  /** Implements the `send` operation. */
  send(flags: number, data: Uint8Array = new Uint8Array(0)): void {
    const header = streamHeader(flags, this.txSequence, RX_BUF + this.consumed);
    const body =
      flags & F_SYN ? concatBytes(uint32Le((this.port.mtu & 0xffff) << 16), header, data) : concatBytes(header, data);
    const kind = flags & F_SYN ? 2 : 1;
    this.port.write(padded(concatBytes(transportHeader(kind, body.length, this.local, this.remote & 0x3ff), body)));
    this.txSequence = (this.txSequence + 1) & 0xff;
    this.sent += data.length;
    this.lastTx = nowSeconds();
  }

  /** Implements the `receive` helper in the stream module. */
  receive(message: TransportMessage): void {
    if (message.flags === null) return;
    this.checkRoute(message);
    if (message.flags & F_SYN) return this.receiveSyn(message);
    if (this.rxSequence === null) throw new ProtocolError("the unit sent data before its SYN");
    if (((message.sequence - this.rxSequence) & 0xff) !== 1) {
      throw new ProtocolError("stream sequence gap: " + message.sequence + " after " + this.rxSequence);
    }
    this.rxSequence = message.sequence;
    this.receiveData(message);
    if (message.flags & F_FIN) throw new ProtocolError("the unit closed the stream");
  }

  /** Checks the route. */
  private checkRoute(message: TransportMessage): void {
    if ((message.source & 0xff) !== (this.remote & 0xff) || message.destination !== this.local) {
      throw new ProtocolError("a message for another stream reached " + this.local.toString(16));
    }
  }

  /** Implements the `receiveSyn` helper in the stream module. */
  private receiveSyn(message: TransportMessage): void {
    if (this.rxSequence !== null) throw new ProtocolError("the unit sent a second SYN");
    this.rxSequence = message.sequence;
    this.peerMtu = message.mtu;
    this.peerWindow = message.window;
  }

  /** Implements the `receiveData` helper in the stream module. */
  private receiveData(message: TransportMessage): void {
    if (message.flags === null) return;
    if (message.flags & (F_DATA | F_WIN)) this.peerWindow = message.window;
    if (message.flags & F_DATA && message.data.length > 0) this.rx = concatBytes(this.rx, message.data);
  }

  /** Implements the `poll` helper in the stream module. */
  poll(): boolean {
    return this.port.poll(100, this);
  }

  /** Implements the `connect` operation. */
  connect(timeout = 3.0): void {
    this.send(F_SYN | (this.heartbeat ? F_HBREQ : 0));
    const end = nowSeconds() + timeout;
    while (this.rxSequence === null) {
      if (nowSeconds() > end) throw new ProtocolError("no SYN reply from the unit within " + timeout.toFixed(1) + " s");
      if (!this.poll()) sleepSeconds(0.001);
    }
  }

  /** Implements the `write` operation. */
  write(data: Uint8Array, timeout = 3.0): void {
    const end = nowSeconds() + timeout;
    while (this.sent + data.length > this.peerWindow) {
      if (nowSeconds() > end)
        throw new ProtocolError("the unit kept its window closed for " + timeout.toFixed(1) + " s");
      if (!this.poll()) sleepSeconds(0.001);
    }
    if (this.peerMtu && data.length > this.peerMtu - 16) {
      throw new ProtocolError("a payload larger than the unit takes in one message");
    }
    this.send(F_DATA, data);
  }

  /** Implements the `read` operation. */
  read(count: number, timeout = 3.0): Uint8Array {
    const end = nowSeconds() + timeout;
    while (this.rx.length < count) {
      if (nowSeconds() > end) {
        throw new ProtocolError("timed out waiting for the unit (" + this.rx.length + " of " + count + " bytes)");
      }
      if (!this.poll()) sleepSeconds(0.001);
    }
    const out = this.rx.slice(0, count);
    this.rx = this.rx.slice(count);
    this.consumed += count;
    return out;
  }

  /** Implements the `sleep` helper in the stream module. */
  sleep(seconds: number): void {
    const end = nowSeconds() + seconds;
    while (nowSeconds() < end) {
      const remaining = end - nowSeconds();
      const millis = Math.max(1, Math.min(100, remaining * 1000));
      this.port.poll(Math.floor(millis), this);
    }
  }

  /** Implements the `windowUpdate` helper in the stream module. */
  windowUpdate(): void {
    this.send(F_WIN);
  }
}

export class Port implements StreamPort {
  readonly mtu: number;
  readonly streams: Stream[] = [];
  heartbeatIntervalSeconds = HB_INTERVAL;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private bridgeSink: ((message: TransportMessage) => void) | null = null;

  /** Initializes the Port instance and its dependencies. */
  constructor(
    readonly link: UsbLinkLike,
    readonly trace: UsbTrace = () => undefined,
  ) {
    this.mtu = link.mtu;
  }

  /** Implements the `write` operation. */
  write(data: Uint8Array): void {
    this.link.write(data);
  }

  /** Implements the `poll` helper in the stream module. */
  poll(timeoutMs = 100, forStream?: Stream): boolean {
    const buf = this.link.read(timeoutMs);
    if (buf.length > 0) this.route(buf, forStream);
    this.heartbeat(forStream);
    return buf.length > 0;
  }

  /** Gives the link-bridge relay the messages tool streams exchange on port 0x03F1. */
  setBridgeSink(sink: ((message: TransportMessage) => void) | null): void {
    this.bridgeSink = sink;
  }

  /** Writes a tool frame and reads the reply in the same turn, keeping large look reads fast. */
  writeBridgeFrame(data: Uint8Array): void {
    this.link.write(data);
    this.poll(10);
  }

  /** Implements the `route` helper in the stream module. */
  private route(buf: Uint8Array, forStream?: Stream): void {
    for (const message of parseMessages(buf)) this.routeOne(message, forStream);
  }

  /** Implements the `routeOne` helper in the stream module. */
  private routeOne(message: TransportMessage, forStream?: Stream): void {
    if (
      this.bridgeSink &&
      message.source === 0x03f1 &&
      message.destination >= 0x10f0 &&
      message.destination <= 0x10f3
    ) {
      this.bridgeSink(message);
      return;
    }
    const target = this.streamFor(message) ?? forStream ?? this.streams[0];
    if (target === undefined) return;
    try {
      target.receive(message);
    } catch (error) {
      if (this.propagates(error, target, forStream)) throw error;
      this.trace("floor usb: stream " + target.local.toString(16) + " dropped");
    }
  }

  /** Implements the `heartbeat` helper in the stream module. */
  private heartbeat(forStream?: Stream): void {
    const now = nowSeconds();
    const openStreams =
      forStream === undefined ? this.streams : [forStream, ...this.streams.filter((s) => s !== forStream)];
    for (const stream of openStreams) {
      if (stream.heartbeat && stream.rxSequence !== null && now - stream.lastTx >= this.heartbeatIntervalSeconds) {
        stream.send(F_HB);
      }
    }
  }

  /** Starts the heartbeat. */
  startHeartbeat(interval = 0.4): void {
    if (this.heartbeatTimer !== null) return;
    this.heartbeatTimer = setInterval(() => {
      try {
        this.poll(50);
      } catch (error) {
        this.trace("floor usb: the heartbeat stopped (" + String(error) + ")");
        this.stopHeartbeat();
      }
    }, interval * 1000);
  }

  /** Stops the heartbeat. */
  stopHeartbeat(): void {
    if (this.heartbeatTimer === null) return;
    clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = null;
  }

  /** Implements the `heartbeatRunning` helper in the stream module. */
  heartbeatRunning(): boolean {
    return this.heartbeatTimer !== null;
  }

  /** Implements the `propagates` helper in the stream module. */
  private propagates(error: unknown, target: Stream, forStream?: Stream): boolean {
    if (!(error instanceof ProtocolError)) return true;
    return target === forStream || this.streams.length === 0 || target === this.streams[0];
  }

  /** Implements the `streamFor` helper in the stream module. */
  private streamFor(message: TransportMessage): Stream | undefined {
    if (message.flags === null) return undefined;
    return this.streams.find(
      (stream) => (message.source & 0xff) === (stream.remote & 0xff) && message.destination === stream.local,
    );
  }
}
