// The unit's editor (service 6), notify (service 4) and librarian/control (service 2) streams.

import {
  CMD_CLEAR_BLOCK,
  CMD_GET_CURRENT,
  CMD_GET_EDITBUF,
  CMD_LIB_PRESET_LIST,
  CMD_LIB_RENAME_SETLIST,
  CMD_LIB_RENAME_PRESET,
  CMD_LOAD_PRESET,
  CMD_SAVE_PRESET,
  CMD_SELECT_BLOCK,
  CMD_SET_EDITBUF,
  CMD_SET_ENABLED,
  CMD_SET_MODEL,
  CMD_SET_PARAM,
  EDITOR,
  INFO_COMMAND,
  K_BLOCK,
  K_COMMIT,
  K_ENABLED,
  K_MODEL,
  K_MODEL_REF,
  K_MODIFIED,
  K_NAME,
  K_PAIRED,
  K_PAIRED_MODEL,
  K_PARAM_INDEX,
  K_PATH,
  K_PBLOB,
  K_PRESET,
  K_SETLIST,
  K_VALUE,
  LIBRARIAN,
  NOTIFY,
  OP_LIST_SETLISTS,
  PENDING,
  type Pending,
} from "./constants";
import { Channel } from "./channel";
import { waitForCompletion } from "./editorCompletion";
import { FloorUsbError, ProtocolError } from "./errors";
import { presetNamesFromReply, setlistNamesFromReply } from "./editorPresets";
import { asciiField, decodeName } from "./names";
import { Port } from "./stream";
import { IrOperations, type UploadIrOptions } from "./irOps";
import type { UsbLinkLike } from "./transport";
import {
  UsbF32,
  isUsbMap,
  mapBool,
  mapGet,
  mapNumber,
  usbMap,
  type TransportMessage,
  type UsbMap,
  type UsbTrace,
  type UsbValue,
} from "./types";
import { assertBlock, assertModelNumber, assertParamIndex, assertParamValue } from "./validate";

export interface EditorOptions {
  link: UsbLinkLike;
  timeout?: number;
  notify?: boolean;
  trace?: UsbTrace;
  irPollSeconds?: number;
  irWaitSeconds?: number;
  heartbeatIntervalSeconds?: number;
}

export interface CurrentPreset {
  setlist: number;
  preset: number;
  name: string;
  modified: boolean;
}

export interface SetBlockParamOptions {
  float?: boolean;
}

/** Requires the value. */
function requireValue(reply: UsbValue | Pending, label: string): UsbValue {
  if (reply === PENDING) throw new ProtocolError(label + " was answered as pending");
  return reply;
}

/** Implements the `pendingAcknowledged` helper in the editor module. */
function pendingAcknowledged(reply: UsbValue | Pending): boolean {
  return reply !== PENDING && reply !== null;
}

export class Editor {
  readonly port: Port;
  readonly editor: Channel;
  readonly notify: Channel | null;
  private librarianChannel: Channel | null = null;
  private readonly timeout: number;
  private readonly trace: UsbTrace;
  private readonly ir: IrOperations;
  private readonly deferredNotifications: UsbValue[] = [];

  /** Initializes the Editor instance and its dependencies. */
  constructor(options: EditorOptions) {
    this.timeout = options.timeout ?? 3.0;
    this.trace = options.trace ?? (() => undefined);
    this.port = new Port(options.link, this.trace);
    this.ir = new IrOperations({
      /** Implements the `channel` helper in the editor module. */
      channel: () => this.librarian,
      timeout: this.timeout,
      pollSeconds: options.irPollSeconds,
      waitSeconds: options.irWaitSeconds,
    });
    if (options.heartbeatIntervalSeconds !== undefined) {
      this.port.heartbeatIntervalSeconds = options.heartbeatIntervalSeconds;
    }
    this.editor = new Channel(this.port, EDITOR.local, EDITOR.remote, EDITOR.svc, this.timeout, this.trace);
    this.notify =
      options.notify === false
        ? null
        : new Channel(this.port, NOTIFY.local, NOTIFY.remote, NOTIFY.svc, this.timeout, this.trace);
  }

  /** Returns the librarian value. */
  get librarian(): Channel {
    this.librarianChannel ??= new Channel(
      this.port,
      LIBRARIAN.local,
      LIBRARIAN.remote,
      LIBRARIAN.svc,
      this.timeout,
      this.trace,
    );
    return this.librarianChannel;
  }

  /** Implements the `settle` helper in the editor module. */
  private settle(seconds: number): void {
    if (seconds <= 0) return;
    if (this.notify !== null) this.notify.drain(Math.max(seconds, 1.0));
    else this.editor.idle(seconds);
  }

  /** Implements the `traceReply` helper in the editor module. */
  private traceReply(label: string, reply: UsbValue | Pending): void {
    if (pendingAcknowledged(reply)) this.trace("floor usb: " + label + " answered " + String(reply));
  }

  /** Implements the `current` helper in the editor module. */
  current(): CurrentPreset {
    const reply = requireValue(this.editor.request(CMD_GET_CURRENT, usbMap()), "the current preset reply");
    if (!isUsbMap(reply)) throw new FloorUsbError("the current preset reply was not a map");
    return {
      setlist: mapNumber(reply, K_SETLIST),
      preset: mapNumber(reply, K_PRESET),
      name: decodeName(mapGet(reply, K_NAME)),
      modified: mapBool(reply, K_MODIFIED),
    };
  }

  /** Implements the `info` helper in the editor module. */
  info(): UsbMap | null {
    try {
      const reply = this.editor.request(INFO_COMMAND, usbMap(), { timeout: Math.max(this.timeout, 4) });
      return isUsbMap(reply) ? reply : null;
    } catch (error) {
      if (!(error instanceof FloorUsbError)) throw error;
      return null;
    }
  }

  /** Routes the bridge port's replies to the linked Floor-tool relay. */
  setBridgeSink = (sink: ((message: TransportMessage) => void) | null): void => this.port.setBridgeSink(sink);

  /** Writes one relayed frame from a linked Floor tool on the shared link. */
  writeBridgeFrame = (data: Uint8Array): void => this.port.writeBridgeFrame(data);

  /** Reads and returns any complete notification messages without waiting for more. */
  pollNotifications(): UsbValue[] {
    this.port.poll(1);
    const fresh = this.notify?.takeAvailable() ?? [];
    if (this.deferredNotifications.length === 0) return fresh;
    return [...this.deferredNotifications.splice(0), ...fresh];
  }

  /** Implements the `editBuffer` helper in the editor module. */
  editBuffer(): Uint8Array {
    const reply = requireValue(
      this.editor.request(CMD_GET_EDITBUF, usbMap(), { timeout: Math.max(this.timeout, 5) }),
      "the edit buffer reply",
    );
    const blob = isUsbMap(reply) ? mapGet(reply, K_PBLOB) : reply;
    if (!(blob instanceof Uint8Array)) throw new FloorUsbError("the edit buffer reply was not a preset blob");
    return blob.slice();
  }

  /** Sets the edit buffer. */
  setEditBuffer(blob: Uint8Array, settle = 0.5): void {
    if (settle > 0) this.deferredNotifications.length = 0;
    const reply = this.editor.request(CMD_SET_EDITBUF, usbMap([[K_PBLOB, blob]]), {
      timeout: Math.max(this.timeout, 10),
    });
    this.traceReply("edit buffer write", reply);
    if (settle > 0) {
      const waited = waitForCompletion(
        this.notify,
        () => this.port.poll(1),
        this.editor.sequence,
        Math.min(settle, 0.25),
        this.deferredNotifications,
      );
      if (!waited && this.notify === null) this.editor.idle(Math.min(settle, 0.25));
    }
  }

  /** Selects the block. */
  selectBlock(block: number): void {
    const slot = assertBlock(block);
    this.editor.request(
      CMD_SELECT_BLOCK,
      usbMap([
        [K_BLOCK, slot],
        [K_PATH, 0],
      ]),
    );
  }

  /** Clears the block. */
  clearBlock(block: number): void {
    const slot = assertBlock(block);
    this.selectBlock(slot);
    this.editor.request(CMD_CLEAR_BLOCK, usbMap([[K_BLOCK, slot]]));
  }

  /** Sets the block model. */
  setBlockModel(block: number, model: number, paired: number | null = null): void {
    const slot = assertBlock(block);
    const chosen = assertModelNumber(model);
    const cab = paired === null ? null : assertModelNumber(paired);
    this.selectBlock(slot);
    this.editor.request(
      CMD_SET_MODEL,
      usbMap([
        [K_BLOCK, slot],
        [
          K_MODEL_REF,
          usbMap([
            [K_PAIRED, cab !== null],
            [K_MODEL, chosen],
            [K_PAIRED_MODEL, cab === null ? -1 : cab],
          ]),
        ],
      ]),
    );
  }

  /** Sets the block param. */
  setBlockParam(block: number, index: number, value: boolean | number, options: SetBlockParamOptions = {}): void {
    const slot = assertBlock(block);
    const param = assertParamIndex(index);
    const typed = assertParamValue(value);
    const forceFloat = options.float ?? (typeof typed === "number" && !Number.isInteger(typed));
    const wireValue = forceFloat && typeof typed === "number" ? new UsbF32(typed) : typed;
    this.editor.request(
      CMD_SET_PARAM,
      usbMap([
        [K_BLOCK, slot],
        [K_COMMIT, true],
        [K_PATH, 0],
        [K_PARAM_INDEX, param],
        [K_VALUE, wireValue],
      ]),
    );
  }

  /** Sets the block enabled. */
  setBlockEnabled(block: number, enabled: boolean): void {
    const slot = assertBlock(block);
    this.editor.request(
      CMD_SET_ENABLED,
      usbMap([
        [K_BLOCK, slot],
        [K_ENABLED, Boolean(enabled)],
      ]),
    );
  }

  /** Saves the preset. */
  savePreset(setlist = 0, preset = 0, name = "", settle = 0.75): void {
    const reply = this.editor.request(
      CMD_SAVE_PRESET,
      usbMap([
        [K_SETLIST, setlist],
        [K_PRESET, preset],
        [K_NAME, (name || "") + "\0"],
      ]),
    );
    this.traceReply("save preset", reply);
    this.settle(settle);
  }

  /** Implements the `renamePreset` helper in the editor module. */
  renamePreset(setlist: number, preset: number, name: string, settle = 0.75): void {
    const reply = this.librarian.request(
      CMD_LIB_RENAME_PRESET,
      usbMap([
        [K_SETLIST, setlist],
        [K_PRESET, preset],
        [K_NAME, asciiField(name)],
      ]),
    );
    this.traceReply("preset rename", reply);
    this.settle(settle);
  }

  /** Renames one of the Floor's setlists through the librarian service. */
  renameSetlist(setlist: number, name: string, settle = 0.75): void {
    const reply = this.librarian.request(
      CMD_LIB_RENAME_SETLIST,
      usbMap([
        [K_SETLIST, setlist],
        [K_NAME, asciiField(name)],
      ]),
    );
    this.traceReply("setlist rename", reply);
    this.settle(settle);
  }

  /** Loads the preset. */
  loadPreset(preset: number, setlist = 0, settle = 0.6): CurrentPreset {
    this.editor.request(
      CMD_LOAD_PRESET,
      usbMap([
        [K_SETLIST, setlist],
        [K_PRESET, preset],
      ]),
      { timeout: Math.max(this.timeout, 10) },
    );
    this.settle(settle);
    return this.current();
  }

  /** Implements the `presetNames` helper in the editor module. */
  presetNames(setlist = 0): string[] {
    const reply = requireValue(
      this.librarian.request(CMD_LIB_PRESET_LIST, usbMap([[K_SETLIST, setlist]]), {
        timeout: Math.max(this.timeout, 5),
      }),
      "the preset list reply",
    );
    return Array.isArray(reply) ? presetNamesFromReply(reply) : [];
  }

  /** Implements the `setlistNames` helper in the editor module. */
  setlistNames(): string[] {
    const reply = requireValue(
      this.librarian.request(OP_LIST_SETLISTS, null, { timeout: Math.max(this.timeout, 5) }),
      "the setlist reply",
    );
    return Array.isArray(reply) ? setlistNamesFromReply(reply) : [];
  }

  /** Implements the `irSlots` helper in the editor module. */
  irSlots(): [number, string][] {
    return this.ir.slots();
  }

  /** Implements the `irDescriptor` helper in the editor module. */
  irDescriptor(slot: number): [string, number | null] | null {
    return this.ir.descriptor(slot);
  }

  /** Implements the `irSamples` helper in the editor module. */
  irSamples(slot: number): number[] | null {
    return this.ir.samples(slot);
  }

  /** Reads the IR. */
  readIr(slot: number): [string, number[]] | null {
    return this.ir.read(slot);
  }

  /** Implements the `uploadIr` helper in the editor module. */
  uploadIr(slot: number, name: string, samples: readonly number[], options: UploadIrOptions = {}): void {
    this.ir.upload(slot, name, samples, options);
  }

  /** Implements the `renameIr` helper in the editor module. */
  renameIr(slot: number, name: string): void {
    this.ir.rename(slot, name);
  }

  /** Clears the IR. */
  clearIr(slot: number): void {
    this.ir.clear(slot);
  }

  /** Implements the `close` operation. */
  close(): void {
    this.port.stopHeartbeat();
    if (this.notify !== null) {
      try {
        this.notify.drain(0.2);
      } catch (error) {
        this.trace("floor usb: could not drain notify while closing (" + String(error) + ")");
      }
    }
    for (const channel of [this.librarianChannel, this.editor, this.notify]) {
      if (channel === null) continue;
      channel.close();
    }
    try {
      this.port.link.close?.();
    } catch (error) {
      this.trace("floor usb: could not close the USB link (" + String(error) + ")");
    }
  }
}
