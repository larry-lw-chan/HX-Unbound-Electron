import { describe, expect, it } from "vitest";

import {
  CMD_CLEAR_BLOCK,
  CMD_GET_CURRENT,
  CMD_GET_EDITBUF,
  CMD_LIB_RENAME_SETLIST,
  CMD_LIB_RENAME_PRESET,
  CMD_LOAD_PRESET,
  CMD_SAVE_PRESET,
  CMD_SET_EDITBUF,
  CMD_SET_ENABLED,
  CMD_SET_MODEL,
  CMD_SET_PARAM,
  CMD_SELECT_BLOCK,
  Editor,
  F_DATA,
  F_SYN,
  K_BLOCK,
  K_ENABLED,
  K_MODEL,
  K_MODEL_REF,
  K_NAME,
  K_PAIRED,
  K_PAIRED_MODEL,
  K_PARAM_INDEX,
  K_PBLOB,
  K_PRESET,
  K_SETLIST,
  K_VALUE,
  asciiField,
  mapGet,
  parseMessages,
  ProtocolError,
  Stream,
  Port,
  PENDING,
  mapNumber,
  usbMap,
  type UsbMap,
} from "../../src/domain/backend/usb";
import { CountingUnit, FakeUnit, message } from "./fixtures/usbFakeUnit";
import { parameterNotice } from "./fixtures/helixNotifications";

function bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function unitEditor(unit: FakeUnit, extra: { notify?: boolean } = {}): Editor {
  return new Editor({ link: unit, trace: () => undefined, ...extra });
}

function asMap(value: unknown): UsbMap {
  if (!(value instanceof Map)) throw new Error("expected a map");
  return value as UsbMap;
}

function sent(unit: FakeUnit, command: number): UsbMap[] {
  return unit.commands.filter(([item]) => item === command).map(([, params]) => asMap(params));
}

function equalBytes(value: unknown, expected: Uint8Array): void {
  expect(Array.from(value as Uint8Array)).toEqual(Array.from(expected));
}

describe("Editor request/reply over a fake unit", () => {
  it("reads the current preset and the edit buffer", () => {
    const blob = bytes("l6-helix\0payload");
    const unit = new FakeUnit({ blob });
    const editor = unitEditor(unit);
    expect(editor.current()).toEqual({ setlist: 0, preset: 0, name: "US Double Nrm", modified: false });
    expect(Array.from(editor.editBuffer())).toEqual(Array.from(blob));
    expect(unit.commands.map(([command]) => command).filter((command) => command !== 0x01)).toEqual([
      CMD_GET_CURRENT,
      CMD_GET_EDITBUF,
    ]);
  });

  it("writes the edit buffer back, loads a preset and reads names", () => {
    const unit = new FakeUnit();
    const editor = unitEditor(unit);
    editor.setEditBuffer(bytes("l6-helix\0payload"), 0);
    expect(Array.from(unit.writtenBlobs[0]!)).toEqual(Array.from(bytes("l6-helix\0payload")));
    expect(editor.loadPreset(4, 1, 0).name).toBe("US Double Nrm");
    const loaded = sent(unit, CMD_LOAD_PRESET)[0]!;
    expect(mapNumber(loaded, K_SETLIST)).toBe(1);
    expect(mapNumber(loaded, K_PRESET)).toBe(4);
    expect(editor.presetNames(0)).toEqual(["US Double Nrm", "Brit J-45"]);
    expect(editor.setlistNames()).toEqual(["PRESETS", "USER 1"]);
  });

  it("raises the unit error for a refused command and returns PENDING for a deferred one", () => {
    const refused = unitEditor(new FakeUnit({ refuse: { [CMD_GET_EDITBUF]: 2 } }));
    expect(() => refused.editBuffer()).toThrow(/refused/);
    const unit = new FakeUnit({ pending: [CMD_SET_EDITBUF] });
    const editor = unitEditor(unit);
    const reply = editor.editor.request(CMD_SET_EDITBUF, usbMap([[K_PBLOB, bytes("x")]]), { pendingWait: 0.05 });
    expect(reply).toBe(PENDING);
    expect(editor.editor.sequence).toBe(1);
  });

  it("sends save and rename with the unit name shape", () => {
    const unit = new FakeUnit();
    const editor = unitEditor(unit);
    editor.savePreset(2, 5, "My Preset", 0);
    const saved = sent(unit, CMD_SAVE_PRESET)[0]!;
    expect(mapNumber(saved, K_SETLIST)).toBe(2);
    expect(mapNumber(saved, K_PRESET)).toBe(5);
    equalBytes(mapGet(saved, K_NAME), bytes("My Preset\0"));

    editor.renamePreset(2, 1, "Renamed", 0);
    expect(editor.presetNames(2)).toEqual(["US Double Nrm", "Renamed"]);
    const renamed = sent(unit, CMD_LIB_RENAME_PRESET)[0]!;
    equalBytes(mapGet(renamed, K_NAME), asciiField("Renamed"));
  });

  it("renames a setlist through the librarian command the standalone editor uses", () => {
    const unit = new FakeUnit();
    const editor = unitEditor(unit);
    editor.renameSetlist(1, "Second", 0);
    expect(editor.setlistNames()).toEqual(["PRESETS", "Second"]);
    const renamed = sent(unit, CMD_LIB_RENAME_SETLIST)[0]!;
    expect(mapNumber(renamed, K_SETLIST)).toBe(1);
    equalBytes(mapGet(renamed, K_NAME), asciiField("Second"));
  });

  it("keeps the NUL terminator on a full-length preset name", () => {
    equalBytes(asciiField("1234567890123456"), bytes("1234567890123456\0"));
  });

  it("carries the typed direct-edit parameters", () => {
    const unit = new FakeUnit();
    const editor = unitEditor(unit);
    editor.clearBlock(4);
    editor.setBlockModel(4, 101, 62);
    editor.setBlockParam(4, 2, true);
    editor.setBlockParam(4, 2, 7);
    editor.setBlockParam(4, 2, 0.5);
    editor.setBlockEnabled(4, false);
    expect(sent(unit, CMD_SELECT_BLOCK)[0]!.get(K_BLOCK)).toBe(4);
    expect(sent(unit, CMD_CLEAR_BLOCK)[0]!.get(K_BLOCK)).toBe(4);
    const ref = asMap(sent(unit, CMD_SET_MODEL)[0]!.get(K_MODEL_REF));
    expect(ref.get(K_PAIRED)).toBe(true);
    expect(ref.get(K_MODEL)).toBe(101);
    expect(ref.get(K_PAIRED_MODEL)).toBe(62);
    expect(sent(unit, CMD_SET_PARAM).map((params) => params.get(K_VALUE))).toEqual([true, 7, 0.5]);
    expect(
      sent(unit, CMD_SET_PARAM).every((params) => params.get(K_BLOCK) === 4 && params.get(K_PARAM_INDEX) === 2),
    ).toBe(true);
    expect(sent(unit, CMD_SET_ENABLED)[0]!.get(K_ENABLED)).toBe(false);
  });

  it("keeps the editor reply while a notify-stream message shares the transfer", () => {
    const note = new Uint8Array([0x83, 0x66, 0x01, 0x64, 0x0a, 0x65, 0x80]);
    const body = new Uint8Array([1, 0, 4, 0, note.length, 0, 0, 0, ...note]);
    const unit = new FakeUnit({ notifyOnCurrent: body });
    const editor = unitEditor(unit);
    expect(editor.current().name).toBe("US Double Nrm");
    const notes = editor.notify!.drain(0.01);
    expect(notes.some((item) => item instanceof Map && item.get(0x64) === 0x0a)).toBe(true);
  });

  it("consumes complete notifications without waiting and returns their window credit", () => {
    const unit = new FakeUnit();
    const editor = unitEditor(unit);
    const before = unit.windowMessages;
    unit.emitNotify(parameterNotice(3, 0, 0.1));
    const notes = editor.pollNotifications();
    expect(notes).toHaveLength(1);
    expect(mapGet(asMap(notes[0]), 0x69)).toBe(0x1e);
    expect(unit.windowMessages).toBeGreaterThan(before);
  });

  it("waits for a matching edit-buffer completion and discards earlier notifications from the old buffer", () => {
    const unit = new FakeUnit({ blob: bytes("l6-helix\0payload"), completeEdits: true });
    const editor = unitEditor(unit);
    unit.emitNotify(parameterNotice(3, 0, 0.1));
    const started = Date.now();
    editor.setEditBuffer(bytes("l6-helix\0payload"), 0.2);
    expect(Date.now() - started).toBeLessThan(150);
    expect(editor.pollNotifications()).toEqual([]);
  });

  it("falls back after the bounded edit-buffer completion timeout", () => {
    const unit = new FakeUnit({ blob: bytes("l6-helix\0payload") });
    const editor = unitEditor(unit);
    const started = Date.now();
    editor.setEditBuffer(bytes("l6-helix\0payload"), 0.05);
    expect(Date.now() - started).toBeGreaterThanOrEqual(40);
    expect(Date.now() - started).toBeLessThan(200);
    expect(unit.writtenBlobs).toHaveLength(1);
  });

  it("closes the link when the editor goes", () => {
    const unit = new FakeUnit();
    const editor = unitEditor(unit);
    editor.close();
    expect(unit.closed).toBe(true);
  });

  it("sends heartbeats while the editor is idle", async () => {
    const unit = new CountingUnit();
    const editor = unitEditor(unit);
    editor.port.heartbeatIntervalSeconds = 0.05;
    editor.port.startHeartbeat(0.02);
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(unit.heartbeats).toBeGreaterThan(0);
    editor.port.stopHeartbeat();
    expect(editor.port.heartbeatRunning()).toBe(false);
    expect(editor.current().name).toBe("US Double Nrm");
  });
});

describe("Stream and Port checks", () => {
  it("routes SYN/data and refuses a sequence gap", () => {
    const unit = new FakeUnit();
    const port = new Port(unit);
    const stream = new Stream(port, 0x1000, 0x03ed);
    stream.receive(message({ flags: F_SYN, sequence: 0, mtu: 512, window: 0x1000 }));
    expect(() => stream.receive(message({ flags: F_DATA, sequence: 2 }))).toThrow(ProtocolError);
    const before = parseMessages(new Uint8Array(0));
    expect(before).toEqual([]);
  });

  it("keeps a heartbeat count across port polling", () => {
    const unit = new CountingUnit();
    const port = new Port(unit);
    const stream = new Stream(port, 0x1000, 0x03ed);
    port.streams.push(stream);
    stream.receive(message({ flags: F_SYN, sequence: 0, mtu: 512, window: 0x1000 }));
    stream.lastTx = 0;
    port.heartbeatIntervalSeconds = 0.001;
    port.poll(1);
    expect(unit.heartbeats).toBeGreaterThan(0);
  });
});
