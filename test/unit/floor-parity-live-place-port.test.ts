import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import type { LiveEditor } from "../../src/domain/backend/live";
import {
  CMD_LIB_READ_PRESET,
  CMD_LIB_WRITE_PRESET,
  K_NAME,
  K_PBLOB,
  K_PRESET,
  K_SETLIST,
} from "../../src/domain/backend/usb/constants";
import type { UsbMap } from "../../src/domain/backend/usb/types";
import { LivePresetPlacePort } from "../../src/main/services/floor/LivePresetPlacePort";
import { PresetPlaceService } from "../../src/main/services/floor/PresetPlaceService";
import { ReplacedContentStore } from "../../src/main/services/floor/ReplacedContentStore";

const temporary: string[] = [];

afterEach(() => {
  for (const folder of temporary.splice(0)) fs.rmSync(folder, { recursive: true, force: true });
});

function tempFolder(): string {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "hx-live-place-"));
  temporary.push(folder);
  return folder;
}

/** A small in-memory editor: librarian reads/writes plus names for one setlist. */
function fakeEditor(places: { name: string; bytes: Uint8Array }[]): LiveEditor {
  let setlistNames = ["Set One", "Set Two"];
  const names = () => places.map((place) => place.name);
  const read = (params: UsbMap): Uint8Array | null => {
    const number = Number(params.get(K_PRESET));
    return places[number]?.bytes ?? null;
  };
  const editor = {
    current: () => ({ setlist: 0, preset: 0, name: places[0]?.name ?? "", modified: false }),
    editBuffer: () => bytes("edit-buffer"),
    presetNames: () => names(),
    setlistNames: () => [...setlistNames],
    renamePreset: (setlist: number, preset: number, name: string) => {
      places[preset] = { name, bytes: places[preset]?.bytes ?? new Uint8Array() };
    },
    renameSetlist: (index: number, name: string) => {
      if (index >= 0 && index < setlistNames.length) setlistNames[index] = name;
    },
    librarian: {
      request(command: number, params: UsbMap) {
        if (command === CMD_LIB_READ_PRESET) return read(params);
        if (command !== CMD_LIB_WRITE_PRESET) return null;
        const number = Number(params.get(K_PRESET));
        const name = new TextDecoder().decode(params.get(K_NAME) as Uint8Array).replace(/\0+$/, "");
        places[number] = { name, bytes: params.get(K_PBLOB) as Uint8Array };
        return null;
      },
    },
  };
  return editor as unknown as LiveEditor;
}

function make(places: { name: string; bytes: Uint8Array }[]) {
  const folder = tempFolder();
  const editor = fakeEditor(places);
  const port = new LivePresetPlacePort(editor, folder);
  const service = new PresetPlaceService(port, new ReplacedContentStore(folder));
  return { folder, editor, port, service, places };
}

function bytes(text: string): Uint8Array {
  const blob = new Uint8Array(3200);
  blob.set(new TextEncoder().encode(text));
  return blob;
}

/** The text at the start of a padded preset blob. */
function textOf(blob: Uint8Array | undefined, length: number): string {
  return new TextDecoder().decode(blob?.subarray(0, length));
}

describe("LivePresetPlacePort", () => {
  it("reads a place and its fingerprint through the editor librarian channel", async () => {
    const { port, places } = make([{ name: "First", bytes: bytes("one") }]);
    const place = await port.read({ setlist: 0, number: 0 });
    expect(place.state).toBe("valid");
    expect(place.name).toBe("First");
    expect(place.fingerprint).toMatchObject({ length: 3200, saveCount: 0 });
    expect(await port.list(0)).toHaveLength(places.length);
  });

  it("writes the loaded edit buffer with saveAs and reads it back", async () => {
    const { service, places } = make([{ name: "Taken", bytes: bytes("taken") }]);
    const answer = await service.handle({
      what: "saveAs",
      setlist: 0,
      number: 1,
      name: "Saved As",
      seen: { setlist: 0, number: 0, name: "Taken", fingerprint: null },
    });
    expect(answer.some((message) => message.type === "places" && message.places.what === "done")).toBe(true);
    expect(textOf(places[1]?.bytes, "edit-buffer".length)).toBe("edit-buffer");
    expect(places[1]?.name).toBe("Saved As");
  });

  it("copies stored bytes and pastes them into another place, keeping the replaced content", async () => {
    const { service, places, folder } = make([
      { name: "Source", bytes: bytes("source") },
      { name: "Target", bytes: bytes("target") },
    ]);
    const copied = await service.handle({ what: "copy", from: [{ setlist: 0, number: 0 }] });
    expect(copied.some((message) => message.type === "places" && message.places.what === "copied")).toBe(true);
    const pasted = await service.handle({ what: "paste", from: [], to: { setlist: 0, number: 1 } });
    expect(pasted.some((message) => message.type === "places" && message.places.what === "done")).toBe(true);
    expect(textOf(places[1]?.bytes, "source".length)).toBe("source");
    expect(fs.existsSync(path.join(folder, "replaced presets"))).toBe(true);
  });

  it("renames a place only after the protocol confirms the read-back name", async () => {
    const { service, places } = make([{ name: "Before", bytes: bytes("same") }]);
    const place = await service.handle({
      what: "rename",
      setlist: 0,
      number: 0,
      name: "After",
      seen: { setlist: 0, number: 0, name: "Before", fingerprint: null },
    });
    expect(place.some((message) => message.type === "places" && message.places.what === "done")).toBe(true);
    expect(places[0]?.name).toBe("After");
  });

  it("renames a setlist and returns its fresh read-back name", async () => {
    const { port } = make([{ name: "Before", bytes: bytes("same") }]);
    expect(await port.renameSetlist(1, "Second Set")).toBe(true);
    expect(await port.setlistNames()).toEqual(["Set One", "Second Set"]);
    expect(await port.renameSetlist(1, "trailing ")).toBe(false);
  });
});
