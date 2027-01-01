import { afterEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { inspectPayload } from "../../src/domain/backend/live/floorInventory";
import { liveCatalog, liveDefaults, liveSymbolEntries, FakeLiveEditor } from "./fixtures/liveSessionFixture";
import type { SessionCatalog } from "../../src/domain/backend";
import type { SymbolEntry } from "../../src/domain/backend/live";
import { LiveSessionService } from "../../src/domain/backend/live";
import { wavFromSamples } from "../../src/domain/backend/ir";
import { usbMap } from "../../src/domain/backend/usb";
import type { NamConverterPort } from "../../src/domain/backend/session/types";
import type { LibraryRepository } from "../../src/main/services/LibraryRepository";
import { LiveLibraryService } from "../../src/main/services/LiveLibraryService";
import { LiveSlotService } from "../../src/main/services/LiveSlotService";
import type { PresetDependencyGuard } from "../../src/main/services/floor/PresetDependencyGuard";
import { storeRemoveAction } from "../../src/main/services/LiveSlotVersionActions";
import type { PermanentCaptureRequest } from "../../src/shared/types/floorCapture";

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function namCatalog(): SessionCatalog {
  const catalog = liveCatalog();
  const params = [{ id: "Slot", min: 1, max: 128, default: 1, kind: "knob" }];
  catalog.nam = ["HD2_AmpNAMLite"];
  catalog.models = {
    ...catalog.models,
    HD2_AmpNAMLite: { name: "NAM A2 Lite", key: "amp", category: "NAM", bypass: true, params },
    HD2_AmpNAMPedal: { name: "NAM Pedal", key: "amp", category: "NAM", bypass: true, params },
    HD2_AmpNAMLite16: { name: "NAM Lite 16", key: "amp", category: "NAM", bypass: true, params },
    HD2_AmpNAMLite14: { name: "NAM Lite 14", key: "amp", category: "NAM", bypass: true, params },
  };
  return catalog;
}

function symbol(name: string): SymbolEntry {
  return { symbol: name, parameters: ["Slot"] };
}

function namSymbols(): SymbolEntry[] {
  const table = liveSymbolEntries();
  table[100] = symbol("HD2_AmpNAMLite");
  table[101] = symbol("HD2_AmpNAMPedal");
  table[102] = symbol("HD2_AmpNAMLite16");
  table[103] = symbol("HD2_AmpNAMLite14");
  return table;
}

function namSamples(weights = 0x3fe9e000): number[] {
  const head = new ArrayBuffer(8192);
  const view = new DataView(head);
  view.setUint32(0, 0x3f000000, true);
  view.setUint32(4, 0xbf000000, true);
  view.setUint32(8, 0x40400000, true);
  view.setUint32(12, 0x3f800000, true);
  view.setUint32(16, weights, true);
  return Array.from(new Float32Array(head));
}

function variantSamples(marker: number): number[] {
  const samples = namSamples();
  samples[samples.length - 1] = marker;
  return samples;
}

function namFile(weights: number[] = [0.1, 0.2]): Uint8Array {
  return new TextEncoder().encode(
    JSON.stringify({
      version: "0.5.4",
      architecture: "WaveNet",
      config: {},
      weights,
      metadata: { name: "Plexi", gear_type: "amp" },
    }),
  );
}

function noticeText(messages: { type: string; text?: string }[]): string {
  return messages
    .filter((message) => message.type === "notice")
    .map((message) => message.text ?? "")
    .join(" ");
}

function statusOf(messages: { type: string; kind?: string; data?: unknown }[]): Record<string, unknown> {
  const found = messages.find((message) => message.type === "session" && message.kind === "status");
  return (found?.data ?? {}) as Record<string, unknown>;
}

class FakeIrEditor extends FakeLiveEditor {
  readonly irs = new Map<number, { name: string; samples: number[] }>();
  readonly uploads: [number, string][] = [];

  override irSlots(): [number, string][] {
    return [...this.irs.entries()].sort(([left], [right]) => left - right).map(([slot, pair]) => [slot, pair.name]);
  }

  override readIr(slot: number): [string, number[]] | null {
    const found = this.irs.get(slot);
    return found ? [found.name, [...found.samples]] : null;
  }

  override uploadIr(slot: number, name: string, samples: readonly number[]): void {
    this.uploads.push([slot, name]);
    this.irs.set(slot, { name, samples: [...samples] });
  }

  override clearIr(slot: number): void {
    this.irs.delete(slot);
  }
}

class CorruptingEditor extends FakeIrEditor {
  corruptNext = false;

  override uploadIr(slot: number, name: string, samples: readonly number[]): void {
    const corrupt = this.corruptNext && name.startsWith("~HXUB ");
    this.corruptNext = false;
    super.uploadIr(slot, name, corrupt ? samples.map((value) => value * 0.5) : samples);
  }
}

class NoIrEditor extends FakeIrEditor {
  override irSlots(): [number, string][] {
    throw new Error("User IR slots are not supported by this firmware");
  }

  override uploadIr(slot: number, name: string, samples: readonly number[]): void {
    void slot;
    void name;
    void samples;
    throw new Error("User IR slots are not supported by this firmware");
  }

  override clearIr(slot: number): void {
    void slot;
    throw new Error("User IR slots are not supported by this firmware");
  }
}

class StoreIrEditor extends FakeIrEditor {
  override info() {
    return usbMap([
      ["fmt", 1],
      ["blocks", [[380, 3250]]],
      [
        "store",
        usbMap([
          ["fmt", 2],
          ["kinds", [1, 2, 3]],
          ["versions", 1],
        ]),
      ],
    ]);
  }

  readonly librarian = {
    request: () =>
      usbMap([
        [1, 1],
        [
          2,
          [
            usbMap([
              [11, 1],
              [5, 2],
              [8, "Plexi"],
              [9, new Uint8Array(16).fill(7)],
              [16, 0],
              [42, 1],
              [43, 0x0a11ce01],
            ]),
          ],
        ],
      ]),
  };
}

interface Harness {
  root: string;
  folder: string;
  editor: FakeIrEditor;
  library: LiveLibraryService;
  session: LiveSessionService;
  slots: LiveSlotService;
}

function harness(
  editor: FakeIrEditor = new FakeIrEditor(),
  converter?: NamConverterPort,
  dependencyGuard?: PresetDependencyGuard,
): Harness {
  const root = mkdtempSync(join(tmpdir(), "hx-live-slots-"));
  roots.push(root);
  const folder = join(root, "NAM Library");
  const library = new LiveLibraryService({ folder, ...(converter ? { converter } : {}) });
  const session = new LiveSessionService(namCatalog(), {
    editor,
    symbolEntries: namSymbols(),
    defaults: liveDefaults(),
    ports: { library },
  });
  const slots = new LiveSlotService({
    host: session,
    library,
    ...(converter ? { converter } : {}),
    ...(dependencyGuard ? { dependencyGuard } : {}),
    cacheFolder: join(root, "workbench", "payloads"),
  });
  library.attachSlots(slots);
  return { root, folder, editor, library, session, slots };
}

async function ask(
  session: LiveSessionService,
  request: unknown,
): Promise<{ type: string; text?: string; kind?: string; data?: unknown; state?: unknown }[]> {
  const answer = await session.handle(request);
  return answer as { type: string; text?: string; kind?: string; data?: unknown; state?: unknown }[];
}

function seedWav(
  library: LiveLibraryService,
  samples: number[],
  name = "Plexi",
): { identity: string; raw: Uint8Array } {
  const raw = wavFromSamples(samples);
  const identity = inspectPayload(raw).contentId;
  mkdirSync(library.repository.folder, { recursive: true });
  writeFileSync(join(library.repository.folder, `${identity}.wav`), raw);
  const catalog = library.repository.readCatalog();
  catalog[identity] = { name, irName: name, gear: "amp", added: "2026-12-25", format: ".wav" };
  library.repository.writeCatalog(catalog);
  return { identity, raw };
}

function seedVersion(repository: LibraryRepository, samples: number[]): string {
  const identity = createHash("sha256")
    .update(Buffer.from(samples.map(String).join(",")))
    .digest("hex");
  const catalog = repository.readCatalog();
  catalog[identity] = {
    name: "Plexi",
    irName: "Plexi",
    gear: "amp",
    added: "2026-12-25",
    versions: { pedal: { error: 0.01 } },
  };
  repository.writeCatalog(catalog);
  writeFileSync(repository.versionPath(identity, "pedal"), wavFromSamples(samples));
  return identity;
}

describe("the live User IR slots and capture installs", () => {
  it("reads the unit slots and syncs captures, free IRs and version captures", async () => {
    const h = harness();
    const samples = namSamples();
    const { identity } = seedWav(h.library, samples, "Plexi");
    h.editor.irs.set(0, { name: "Plexi", samples });
    h.editor.irs.set(4, { name: "Vintage IR", samples: [0.4, 0.2, 0.1] });
    const versionSamples = variantSamples(1);
    const versionIdentity = seedVersion(h.library.repository, versionSamples);
    h.editor.irs.set(2, { name: "Plexi PED", samples: versionSamples });

    const opened = await ask(h.session, { name: "levels", value: { do: "open", page: "library" } });
    expect(opened.some((message) => message.type === "session")).toBe(true);
    expect(h.session.state.captures).toContainEqual(
      expect.objectContaining({
        slot: 1,
        id: identity,
        name: "Plexi",
        gear: "amp",
      }),
    );
    expect(h.session.state.irs).toContainEqual({ slot: 5, name: "Vintage IR" });
    expect(h.session.state.versionCaptures).toContainEqual(
      expect.objectContaining({
        slot: 3,
        id: `${versionIdentity}:pedal`,
        name: "Plexi (Pedal)",
      }),
    );
    expect(h.session.state.slot128).toBeNull();
    expect(h.library.repository.entries()[identity]?.irSlots).toEqual([1]);
    expect(h.library.repository.entries()[identity]?.slotState).toBe("verified");
    expect(statusOf(opened)).toMatchObject({ navigation: true, can_install: true, can_audition: false });
  });

  it("shows the capture store list in the active Capture drawer state", () => {
    const h = harness(new StoreIrEditor());
    const { identity } = seedWav(h.library, namSamples(), "Plexi");
    h.slots.sync();
    h.slots.applyState();
    expect(h.session.state.captures).toContainEqual(
      expect.objectContaining({
        slot: 1,
        id: identity,
        name: "Plexi",
        gear: "amp",
        storage: "store",
        variant: "original",
      }),
    );
    expect(h.session.state.irCaptures).toEqual([]);
    expect(h.session.state.irs).toEqual([]);
  });

  it("reads the Floor's slots and capture-store list into the first boot state", () => {
    const h = harness(new StoreIrEditor());
    h.editor.irs.set(4, { name: "Vintage IR", samples: [0.4, 0.2, 0.1] });
    const state = h.session.bootMessages().find((message) => message.type === "state")?.state as {
      captures?: unknown[];
      irs?: unknown[];
    };
    expect(state.captures).toContainEqual(
      expect.objectContaining({ slot: 1, name: "Plexi", storage: "store", variant: "original" }),
    );
    expect(state.irs).toContainEqual({ slot: 5, name: "Vintage IR" });
  });

  it("removes a store capture the drawer showed and reports a refreshed state", async () => {
    const requests: PermanentCaptureRequest[] = [];
    const slots = {
      host: { syncEpoch: "live-test" },
      sync: vi.fn(),
      applyState: vi.fn(),
      permanentCapture: vi.fn(async (request: PermanentCaptureRequest) => {
        requests.push(request);
        return {
          operationId: 1,
          requestId: request.requestId,
          capture: request.capture,
          state: "confirmed",
          address: { storage: "store", number: 3 },
        };
      }),
      notice: (text: string) => [{ type: "notice", text }],
      stateMessage: () => [{ type: "state" }],
      libraryMessages: () => [],
      sessionStatus: () => [],
    } as unknown as LiveSlotService;
    const answer = await storeRemoveAction(slots, {
      arg: 3,
      key: "a".repeat(32),
      version: "original",
      name: "Plexi",
    });
    expect(requests[0]).toMatchObject({
      mode: "remove",
      source: "library",
      chosenAddress: { storage: "store", number: 3 },
      expectedIdentity: "a".repeat(32),
      capture: { version: "original", contentIdentity: "a".repeat(32) },
    });
    expect(answer.some((message) => message.type === "state")).toBe(true);
    expect(slots.sync).toHaveBeenCalled();
    expect(slots.applyState).toHaveBeenCalled();
  });

  it("installs an imported capture with conversion, read-back and state", async () => {
    const wav = wavFromSamples(variantSamples(2));
    const converter: NamConverterPort = { available: () => true, convert: async () => wav };
    const h = harness(new FakeIrEditor(), converter);
    const data = namFile();
    const identity = createHash("sha256").update(Buffer.from(data)).digest("hex");

    const messages = await h.library.importCapture(data, "Plexi.nam");
    expect(noticeText(messages)).toContain("is now in User IR slot 1");
    expect(messages.find((message) => message.type === "captureTransfer")).toMatchObject({
      name: "Plexi.nam",
      drawer: "captures",
    });
    expect(h.editor.irs.get(0)?.name).toBe("Plexi");
    expect(h.session.state.captures).toContainEqual(
      expect.objectContaining({
        slot: 1,
        id: identity,
        name: "Plexi",
        gear: "amp",
      }),
    );
    expect(h.library.repository.entries()[identity]?.irSlots).toEqual([1]);

    const loaded = await ask(h.session, { name: "levels", value: { do: "load", arg: identity } });
    expect(loaded[0]?.type).toBe("state");
    const block = h.session.state.blocks.find((item) => item.id === "block0");
    expect(block).toMatchObject({ model: "HD2_AmpNAMLite", slot: 2 });
    expect(h.editor.irs.get(1)?.name).toBe("Plexi");

    const used = await ask(h.session, { name: "levels", value: { do: "use", arg: identity } });
    expect(used[0]?.type).toBe("state");
    expect(block?.slot).toBe(1);
  });

  it("restores the previous slot when the read-back does not prove the upload", async () => {
    const editor = new CorruptingEditor();
    const h = harness(editor);
    const samples = namSamples();
    const { identity } = seedWav(h.library, samples, "Plexi");
    editor.irs.set(0, { name: "Plexi", samples });
    await ask(h.session, { name: "levels", value: { do: "open", page: "library" } });
    await ask(h.session, { name: "levels", value: { do: "use", arg: identity } });
    editor.irs.set(127, { name: "Foreign 128", samples: [0.7, 0.6, 0.5] });
    h.slots.sync();
    h.slots.applyState();

    const pending = await ask(h.session, { name: "levels", value: { do: "pick", arg: identity } });
    expect(statusOf(pending).replace).toEqual([[128, "Foreign 128"]]);
    expect(h.slots.pending).toEqual({ kind: "preview", identity });

    editor.corruptNext = true;
    const failed = await ask(h.session, { name: "levels", value: { do: "replace", arg: 128 } });
    expect(failed[0]?.type).toBe("notice");
    expect(noticeText(failed)).toContain("did not keep");
    expect(editor.irs.get(127)?.name).toBe("Foreign 128");
    expect(editor.irs.get(127)?.samples).toEqual([0.7, 0.6, 0.5]);
    expect(h.slots.preview).toBeNull();
    expect(h.slots.pending).toBeNull();
    expect(h.session.state.blocks.find((item) => item.id === "block0")?.slot).toBe(1);
    expect(h.session.state.slot128).toEqual({ name: "Foreign 128" });
  });

  it("previews in slot 128 and ends back on the block, and clears only free slots", async () => {
    const h = harness();
    const samples = namSamples();
    const { identity } = seedWav(h.library, samples, "Plexi");
    h.editor.irs.set(0, { name: "Plexi", samples });
    h.editor.irs.set(4, { name: "Spare", samples: [0.4, 0.3, 0.2] });
    await ask(h.session, { name: "levels", value: { do: "open", page: "library" } });
    await ask(h.session, { name: "levels", value: { do: "use", arg: identity } });

    const picked = await ask(h.session, { name: "levels", value: { do: "pick", arg: identity } });
    expect(picked[0]?.type).toBe("state");
    expect(h.editor.irs.get(127)?.name.startsWith("~HXUB ")).toBe(true);
    expect(h.session.state.blocks.find((item) => item.id === "block0")?.slot).toBe(128);
    expect(h.session.state.slot128).toEqual({ name: h.editor.irs.get(127)?.name });

    const ended = await ask(h.session, { name: "levels", value: { do: "end" } });
    expect(ended.some((message) => message.type === "state")).toBe(true);
    expect(h.editor.irs.has(127)).toBe(false);
    expect(h.session.state.blocks.find((item) => item.id === "block0")?.slot).toBe(1);
    expect(h.session.state.slot128).toBeNull();

    const cleared = await ask(h.session, { name: "clear", value: { slots: [5] } });
    expect(cleared.some((message) => message.type === "library")).toBe(true);
    expect(h.editor.irs.has(4)).toBe(false);
    expect(h.session.state.irs).not.toContainEqual({ slot: 5, name: "Spare" });

    const refused = await ask(h.session, { name: "clear", value: { slots: [1] } });
    expect(refused[0]?.type).toBe("notice");
    expect(noticeText(refused)).toContain("used by the loaded preset");
    expect(h.editor.irs.has(0)).toBe(true);
  });

  it("refuses to clear an IR slot that the whole-library dependency guard names as used", async () => {
    const guard = {
      ir: async (slot: number) =>
        slot === 5
          ? {
              allowed: false,
              users: ["Stored User"],
              blocked: [],
              reason: "Used by Stored User. Change those presets before removing it.",
            }
          : { allowed: true, users: [] },
    } as unknown as PresetDependencyGuard;
    const h = harness(new FakeIrEditor(), undefined, guard);
    h.editor.irs.set(4, { name: "Spare", samples: [0.4, 0.3, 0.2] });
    await ask(h.session, { name: "levels", value: { do: "open", page: "library" } });
    const refused = await ask(h.session, { name: "clear", value: { slots: [5] } });
    expect(noticeText(refused)).toContain("Stored User");
    expect(h.editor.irs.has(4)).toBe(true);
  });

  it("imports a WAV IR, refuses duplicates and reports unusable files", () => {
    const h = harness();
    const wav = wavFromSamples([0.1, 0.2, 0.3]);
    const imported = h.library.importIr(wav, "Vintage.wav");
    expect(imported.some((message) => message.type === "state")).toBe(true);
    expect(noticeText(imported)).toContain("Vintage.wav is now in User IR slot 1");
    expect(h.editor.irs.get(0)?.name).toBe("Vintage");
    expect(h.session.state.irs).toContainEqual({ slot: 1, name: "Vintage" });
    expect(noticeText(h.library.importIr(wav, "Again.wav"))).toContain("Again.wav is already in User IR slot 1");
    expect(noticeText(h.library.importIr(new TextEncoder().encode("nope"), "Broken.wav"))).toContain(
      "not a usable IR WAV",
    );
    expect(noticeText(h.library.importIr(wav, "Lead.mp3"))).toContain("Choose a valid .wav impulse response.");
    expect(h.editor.irs.size).toBe(1);
  });

  it("handles version placement, removal and default choice", async () => {
    const h = harness();
    const versionSamples = variantSamples(1);
    const versionIdentity = seedVersion(h.library.repository, versionSamples);
    h.editor.irs.set(2, { name: "Plexi PED", samples: versionSamples });
    await ask(h.session, { name: "levels", value: { do: "open", page: "library" } });
    expect(h.session.state.versionCaptures).toContainEqual(
      expect.objectContaining({
        slot: 3,
        id: `${versionIdentity}:pedal`,
      }),
    );

    const placed = await ask(h.session, {
      name: "levels",
      value: { do: "useVersion", arg: versionIdentity, key: "pedal" },
    });
    expect(placed[0]?.type).toBe("state");
    expect(h.session.state.blocks.find((item) => item.id === "block0")).toMatchObject({
      model: "HD2_AmpNAMPedal",
      slot: 3,
    });
    const refused = await ask(h.session, {
      name: "levels",
      value: { do: "floorRemove", arg: versionIdentity, key: "pedal" },
    });
    expect(refused[0]?.type).toBe("notice");
    expect(noticeText(refused)).toContain("still uses that version");
    expect(h.editor.irs.has(2)).toBe(true);

    const defaulted = await ask(h.session, {
      name: "levels",
      value: { do: "versionDefault", arg: versionIdentity, key: "pedal" },
    });
    expect(defaulted.some((message) => message.type === "library")).toBe(true);
    expect(h.library.repository.defaultVersion(versionIdentity)).toBe("pedal");

    const removed = await ask(h.session, {
      name: "levels",
      value: { do: "versionRemove", arg: versionIdentity, key: "pedal" },
    });
    expect(removed.some((message) => message.type === "state")).toBe(true);
    expect(h.library.repository.entries()[versionIdentity]?.versions).toEqual({});
  });

  it("replaces a full Floor after asking, and clears a version from the Floor when unused", async () => {
    const h = harness();
    const samples = namSamples();
    const { identity } = seedWav(h.library, samples, "Plexi");
    for (let slot = 0; slot < 127; slot += 1) {
      h.editor.irs.set(slot, { name: `Taken ${slot + 1}`, samples: [0.01 * (slot + 1)] });
    }
    await ask(h.session, { name: "levels", value: { do: "open", page: "library" } });
    const pending = await ask(h.session, { name: "levels", value: { do: "load", arg: identity } });
    expect(statusOf(pending).replace).toHaveLength(127);
    expect(h.slots.pending).toEqual({ kind: "load", identity });

    const replaced = await ask(h.session, { name: "levels", value: { do: "replace", arg: 1 } });
    expect(replaced[0]?.type).toBe("state");
    expect(h.editor.irs.get(0)?.name).toBe("Plexi");
    expect(h.session.state.blocks.find((item) => item.id === "block0")?.slot).toBe(1);

    const versionSamples = variantSamples(1);
    const versionIdentity = seedVersion(h.library.repository, versionSamples);
    h.editor.irs.set(2, { name: "Plexi PED", samples: versionSamples });
    h.slots.sync();
    h.slots.applyState();
    const removed = await ask(h.session, {
      name: "levels",
      value: { do: "floorRemove", arg: versionIdentity, key: "pedal" },
    });
    expect(removed.some((message) => message.type === "state")).toBe(true);
    expect(h.editor.irs.has(2)).toBe(false);
    expect(h.session.state.versionCaptures).not.toContainEqual(expect.objectContaining({ slot: 3 }));
  });

  it("degrades gracefully without IR support and refuses unknown actions", async () => {
    const h = harness(new NoIrEditor());
    const opened = await ask(h.session, { name: "levels", value: { do: "open", page: "library" } });
    expect(statusOf(opened).text).toContain("User IR slots are not supported");
    const ir = h.library.importIr(wavFromSamples([0.1, 0.2]), "Vintage.wav");
    expect(ir[0]?.type).toBe("notice");
    expect(noticeText(ir)).toContain("could not be put on the Floor");
    expect(noticeText(await ask(h.session, { name: "levels", value: { do: "load", arg: "demo" } }))).toContain(
      "not in the NAM library",
    );
    expect(
      noticeText(await ask(h.session, { name: "levels", value: { do: "optimize", arg: "x", key: "light16" } })),
    ).toContain("not in the NAM library");
    expect(noticeText(await ask(h.session, { name: "levels", value: { do: "toolsDownload" } }))).toContain(
      "Training tools are not available in this live session yet.",
    );
    expect(noticeText(await ask(h.session, { name: "levels", value: { do: "unknown" } }))).toContain("not available");
  });

  it("keeps level preferences on disk and sends them at boot", async () => {
    const h = harness();
    const levels = { levels: { custom: -18, offsets: { "0:block0": 1.5 } } };
    expect(await ask(h.session, { name: "prefs", value: levels })).toEqual([]);
    expect(h.slots.bootMessages()).toContainEqual({ type: "prefs", prefs: levels });
    expect(h.session.bootMessages()).toContainEqual({ type: "prefs", prefs: levels });
  });
});
