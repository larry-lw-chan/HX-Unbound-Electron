// A unit's side of the Line 6 MessagePort streams.

import {
  F_DATA,
  F_FIN,
  F_HB,
  F_SYN,
  F_WIN,
  K_CMD,
  K_ERR,
  K_NOTIFY_EVENT,
  K_NOTIFY_PAYLOAD,
  K_NAME,
  K_PARAMS,
  K_PBLOB,
  K_PRESET,
  K_RESULT,
  K_SEQ,
  K_SETLIST,
  K_STATUS,
  CMD_GET_CURRENT,
  CMD_GET_EDITBUF,
  CMD_LIB_PRESET_LIST,
  CMD_LIB_RENAME_SETLIST,
  CMD_LIB_RENAME_PRESET,
  CMD_SET_EDITBUF,
  OP_LIST_SETLISTS,
  NOTIFY,
  NOTIFY_EVENT_COMPLETION,
  PENDING,
} from '../../../src/domain/backend/usb/constants';
import { decodeUsbMessagePack } from '../../../src/domain/backend/usb/msgpackDecode';
import { encodeUsbMessagePack } from '../../../src/domain/backend/usb/msgpackEncode';
import { parseMessages, padded, streamHeader, transportHeader } from '../../../src/domain/backend/usb/wire';
import { concatBytes, uint16Le, uint32Le } from '../../../src/domain/backend/usb/binary';
import {
  isUsbMap,
  mapGet,
  usbMap,
  type TransportMessage,
  type UsbMap,
  type UsbValue,
} from '../../../src/domain/backend/usb/types';

interface UnitStream {
  local: number;
  remote: number;
  rx: Uint8Array;
  sequence: number;
}

const SELECTED: Readonly<Record<number, number>> = {
  [0x03ed]: 6,
  [0x03f0]: 4,
  [0x03ef]: 2,
};

function bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function expectMap(value: UsbValue): UsbMap {
  if (!isUsbMap(value)) throw new Error('fixture expected a MessagePack map');
  return value;
}

export class FakeUnit {
  blob: Uint8Array;
  presets: Uint8Array[];
  setlists: Uint8Array[];
  mtu: number;
  refuse: Map<number, number>;
  pending: Set<number>;
  notifyOnCurrent: Uint8Array | null;
  completeEdits: boolean;
  inbound: Uint8Array = new Uint8Array(0);
  streams = new Map<number, UnitStream>();
  commands: [number, UsbValue][] = [];
  writtenBlobs: Uint8Array[] = [];
  windowMessages = 0;
  closed = false;

  constructor(options: {
    blob?: Uint8Array;
    presets?: Uint8Array[];
    mtu?: number;
    refuse?: Record<number, number>;
    pending?: number[];
    notifyOnCurrent?: Uint8Array | null;
    completeEdits?: boolean;
  } = {}) {
    this.blob = options.blob ?? new Uint8Array(0);
    this.presets = options.presets ?? [bytes('US Double Nrm\0'), bytes('Brit J-45\0')];
    this.setlists = [bytes('PRESETS\0'), bytes('USER 1\0')];
    this.mtu = options.mtu ?? 512;
    this.refuse = new Map(Object.entries(options.refuse ?? {}).map(([key, value]) => [Number(key), value]));
    this.pending = new Set(options.pending ?? []);
    this.notifyOnCurrent = options.notifyOnCurrent ?? null;
    this.completeEdits = options.completeEdits ?? false;
  }

  write(data: Uint8Array): void {
    for (const message of parseMessages(data)) {
      if (message.flags === null) continue;
      if (message.flags & F_WIN) this.windowMessages += 1;
      if (message.flags & (F_HB | F_WIN)) continue;
      const key = message.destination;
      if (message.flags & F_SYN) {
        const stream: UnitStream = { local: key, remote: message.source, rx: new Uint8Array(0), sequence: 0 };
        this.streams.set(key, stream);
        this.send(stream, F_SYN, new Uint8Array(0), true);
        continue;
      }
      const stream = this.streams.get(key);
      if (stream === undefined || message.flags & F_FIN) continue;
      stream.rx = concatBytes(stream.rx, message.data);
      this.serve(stream, key);
    }
  }

  read(timeoutMs = 100): Uint8Array {
    void timeoutMs;
    const data = this.inbound;
    this.inbound = new Uint8Array(0);
    return data;
  }

  purge(seconds = 1.0): void {
    void seconds;
  }

  /** Emits a notify-stream message after the streams have been opened. */
  emitNotify(note: UsbValue): void {
    const stream = this.streams.get(NOTIFY.remote);
    if (stream === undefined) throw new Error('the notify stream is not open');
    const payload = encodeUsbMessagePack(note);
    this.send(stream, F_DATA, concatBytes(uint16Le(1), uint16Le(4), uint32Le(payload.length), payload));
  }

  close(): void {
    this.closed = true;
  }

  send(stream: UnitStream, flags: number, payload: Uint8Array, syn = false): void {
    const header = streamHeader(flags, stream.sequence, 0x1000);
    if (syn) {
      const body = concatBytes(uint32Le((this.mtu & 0xffff) << 16), header);
      this.inbound = concatBytes(this.inbound, padded(concatBytes(
        transportHeader(2, body.length, stream.local, stream.remote), body)));
    } else {
      const body = concatBytes(header, payload);
      this.inbound = concatBytes(this.inbound, padded(concatBytes(
        transportHeader(1, body.length, stream.local, stream.remote), body)));
    }
    stream.sequence = (stream.sequence + 1) & 0xff;
  }

  private serve(stream: UnitStream, key: number): void {
    while (stream.rx.length >= 8) {
      const svc = stream.rx[2]! | (stream.rx[3]! << 8);
      const length = (stream.rx[4]! | (stream.rx[5]! << 8) | (stream.rx[6]! << 16) | (stream.rx[7]! << 24)) >>> 0;
      if (stream.rx.length < 8 + length) return;
      const body = stream.rx.slice(8, 8 + length);
      stream.rx = stream.rx.slice(8 + length);
      if (length === 1 && body[0] === svc) {
        this.send(stream, F_DATA, concatBytes(uint16Le(0), uint16Le(0), uint32Le(1), new Uint8Array([svc])));
        continue;
      }
      this.answer(stream, expectMap(decodeUsbMessagePack(body)));
    }
    void key;
  }

  private answer(stream: UnitStream, request: UsbMap): void {
    const command = mapGet(request, K_CMD) as number;
    const params = (mapGet(request, K_PARAMS) ?? usbMap()) as UsbMap;
    const sequence = mapGet(request, K_SEQ) as number;
    this.commands.push([command, params]);
    let reply: UsbMap;
    if (this.pending.has(command)) {
      reply = usbMap([[K_SEQ, sequence], [K_STATUS, 1], [K_RESULT, null]]);
    } else if (this.refuse.has(command)) {
      reply = usbMap([[K_SEQ, sequence], [K_STATUS, 255], [K_RESULT, usbMap([[K_ERR, this.refuse.get(command)!]])]]);
    } else {
      reply = usbMap([[K_SEQ, sequence], [K_STATUS, 0], [K_RESULT, this.result(command, params, stream)]]);
    }
    const payload = encodeUsbMessagePack(reply);
    this.send(stream, F_DATA, concatBytes(uint16Le(1), uint16Le(SELECTED[stream.local] ?? 6), uint32Le(payload.length), payload));
    if (command === CMD_SET_EDITBUF && this.completeEdits) {
      this.emitNotify(usbMap([
        [K_NOTIFY_EVENT, NOTIFY_EVENT_COMPLETION],
        [K_NOTIFY_PAYLOAD, usbMap([[K_SEQ, sequence]])],
      ]));
    }
  }

  private result(command: number, params: UsbMap, stream: UnitStream): UsbValue {
    if (command === CMD_GET_CURRENT) {
      if (this.notifyOnCurrent !== null) {
        const notify = this.streams.get(NOTIFY.remote);
        if (notify !== undefined) this.send(notify, F_DATA, this.notifyOnCurrent);
      }
      return usbMap([[K_SETLIST, 0], [K_PRESET, 0], [K_NAME, bytes('US Double Nrm\0')], [0x75, false]]);
    }
    if (command === CMD_GET_EDITBUF) return this.blob;
    if (command === CMD_SET_EDITBUF) {
      this.writtenBlobs.push(mapGet(params, K_PBLOB) as Uint8Array);
      return null;
    }
    if (command === CMD_LIB_PRESET_LIST) {
      return this.presets.map((name, index) => usbMap([[index, name]]));
    }
    if (command === OP_LIST_SETLISTS) {
      return this.setlists.map((name, index) => usbMap([[index, name]]));
    }
    if (command === CMD_LIB_RENAME_PRESET) {
      const index = mapGet(params, K_PRESET);
      if (typeof index === 'number' && index >= 0 && index < this.presets.length) {
        this.presets[index] = (mapGet(params, K_NAME) as Uint8Array) ?? new Uint8Array(0);
      }
      return null;
    }
    if (command === CMD_LIB_RENAME_SETLIST) {
      const index = mapGet(params, K_SETLIST);
      if (typeof index === 'number' && index >= 0 && index < this.setlists.length) {
        this.setlists[index] = (mapGet(params, K_NAME) as Uint8Array) ?? new Uint8Array(0);
      }
      return null;
    }
    void stream;
    return null;
  }
}

export class CountingUnit extends FakeUnit {
  heartbeats = 0;

  override write(data: Uint8Array): void {
    for (const message of parseMessages(data)) {
      if (message.flags !== null && message.flags & F_HB) this.heartbeats++;
    }
    super.write(data);
  }
}

export function message(overrides: Partial<TransportMessage>): TransportMessage {
  return {
    type: 1,
    version: 2,
    source: 0x03ed,
    destination: 0x1000,
    flags: F_DATA,
    sequence: 1,
    window: 0x1000,
    data: new Uint8Array(0),
    mtu: 0,
    ...overrides,
  };
}

export { PENDING };
