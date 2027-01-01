import { describe, expect, it } from "vitest";

import { LiveSessionService } from "../../src/domain/backend/live";
import { canSetTempo, tempoDestinationMeans, tempoDestinationOf } from "../../src/domain/backend/live/liveTempoActions";
import type { PresetEnds } from "../../src/shared/types/floorAux";
import { FakeLiveEditor, liveCatalog, liveDefaults, liveSymbolEntries } from "./fixtures/liveSessionFixture";

function makeSession(gates?: Record<number, number>) {
  return new LiveSessionService(liveCatalog(), {
    editor: new FakeLiveEditor({ gates }),
    symbolEntries: liveSymbolEntries(),
    defaults: liveDefaults(),
  });
}

function ended(session: LiveSessionService): PresetEnds {
  const answer = ask(session, { name: "ends", value: { what: "read" } });
  return (answer[0] as unknown as { ends: PresetEnds }).ends;
}

function ask(session: LiveSessionService, request: unknown) {
  const answer = session.handle(request);
  if (!Array.isArray(answer)) throw new Error("the live session answered asynchronously");
  return answer;
}

describe("tempo destination", () => {
  it("names Tempo Select values 0..2 and rejects anything else", () => {
    expect(tempoDestinationOf(0)).toBe("snapshot");
    expect(tempoDestinationOf(1)).toBe("preset");
    expect(tempoDestinationOf(2)).toBe("global");
    expect(tempoDestinationOf(3)).toBeNull();
    expect(tempoDestinationOf("snapshot")).toBeNull();
    expect(tempoDestinationOf(undefined)).toBeNull();
  });

  it("explains the destination and only allows a preset tempo when not Global", () => {
    expect(tempoDestinationMeans("snapshot")).toContain("snapshot");
    expect(tempoDestinationMeans("preset")).toContain("preset");
    expect(tempoDestinationMeans("global")).toContain("every preset");
    expect(canSetTempo("snapshot")).toBe(true);
    expect(canSetTempo("preset")).toBe(true);
    expect(canSetTempo("global")).toBe(false);
    expect(canSetTempo(null)).toBe(false);
  });
});

describe("tempoDestination live action", () => {
  it("reads null, sets snapshot/preset/global and refuses another value", () => {
    const session = makeSession();
    expect(ask(session, { name: "tempoDestination", value: { what: "read" } })[0]).toMatchObject({
      type: "tempoDestination",
      tempoDestination: null,
    });
    expect(ask(session, { name: "tempoDestination", value: { what: "set", value: "preset" } })[0]).toMatchObject({
      type: "tempoDestination",
      tempoDestination: "preset",
    });
    expect(ask(session, { name: "tempoDestination", value: { what: "set", value: "bogus" } })[0]).toMatchObject({
      type: "notice",
    });
    expect(ask(session, { name: "tempoDestination", value: { what: "read" } })[0]).toMatchObject({
      tempoDestination: "preset",
    });
  });
});

describe("preset ends live action", () => {
  it("reads the global ends from the blob and sets one as an edit", () => {
    const session = makeSession();
    const read = ask(session, { name: "ends", value: { what: "read" } });
    expect(read[0]).toMatchObject({ type: "ends" });
    const ends = (read[0] as unknown as { ends: Record<string, unknown> }).ends;
    expect(ends.inputZ).toBeNull();
    const set = ask(session, { name: "ends", value: { what: "set", field: "inputZ", value: 2 } });
    expect(Array.isArray(set)).toBe(true);
    const after = ask(session, { name: "ends", value: { what: "read" } });
    expect((after[0] as unknown as { ends: { inputZ: number } }).ends.inputZ).toBe(2);
    const bad = ask(session, { name: "ends", value: { what: "set", field: "nope", value: 1 } });
    expect(bad[0]).toMatchObject({ type: "notice" });
  });
});

describe("tempo destination is kept for every choice", () => {
  it("sets snapshot, preset and global and reads each one back", () => {
    const session = makeSession();
    for (const destination of ["snapshot", "preset", "global"] as const) {
      expect(ask(session, { name: "tempoDestination", value: { what: "set", value: destination } })[0]).toMatchObject({
        type: "tempoDestination",
        tempoDestination: destination,
      });
      expect(ask(session, { name: "tempoDestination", value: { what: "read" } })[0]).toMatchObject({
        tempoDestination: destination,
      });
    }
  });
});

describe("preset ends: impedance/pad, Powercab, DT amp and Variax", () => {
  it("reports unknown ends before the blob holds them", () => {
    const ends = ended(makeSession());
    expect(ends.inputZ).toBeNull();
    expect(ends.inputPad).toBeNull();
    expect(ends.powercab).toBeNull();
    expect(ends.dt).toBeNull();
    expect(ends.powercabMode).toBeNull();
    expect(ends.powercabVoicing).toBeNull();
    expect(ends.variax).toEqual({});
    expect(ends.powercabPart).toBeNull();
    expect(ends.dtPart).toBeNull();
    expect(ends.gates).toEqual({ variax: null, powercab: null, dt: null });
  });

  it("sets and reads impedance and pad as editable preset ends", () => {
    const session = makeSession();
    ask(session, { name: "ends", value: { what: "set", field: "inputZ", value: 3 } });
    ask(session, { name: "ends", value: { what: "set", field: "inputPad", value: 1 } });
    expect(ended(session)).toMatchObject({ inputZ: 3, inputPad: 1 });
  });

  it("keeps the chosen part's Powercab and DT values by name", () => {
    const session = makeSession();
    ask(session, { name: "ends", value: { what: "set", field: "powercab", value: 1 } });
    ask(session, { name: "ends", value: { what: "set", tab: "powercab", name: "speaker", value: 4 } });
    ask(session, { name: "ends", value: { what: "set", tab: "powercab", name: "distance", value: 2.5 } });
    ask(session, { name: "ends", value: { what: "set", field: "dt", value: 2 } });
    ask(session, { name: "ends", value: { what: "set", tab: "dt", name: "channel", value: 1 } });
    const ends = ended(session);
    expect(ends.powercab).toBe(1);
    expect(ends.powercabPart).toEqual({ speaker: 4, distance: 2.5 });
    expect(ends.dt).toBe(2);
    expect(ends.dtPart).toEqual({ channel: 1 });
    expect(ends.powercab).not.toBeNull();
    expect(ends.powercabPart?.speaker).toBe(4);
  });

  it("sets Variax values including a boolean tuning switch", () => {
    const session = makeSession();
    ask(session, { name: "ends", value: { what: "set", tab: "variax", name: "model", value: 5 } });
    ask(session, { name: "ends", value: { what: "set", tab: "variax", name: "customtuning", value: true } });
    ask(session, { name: "ends", value: { what: "set", tab: "variax", name: "str1level", value: 1 } });
    expect(ended(session).variax).toEqual({ model: 5, customtuning: true, str1level: 1 });
  });

  it("reads the Floor's own gate switches over the editor channel", () => {
    const endedWithGates = ended(makeSession({ 33: 1, 250: 2, 324: 0 }));
    expect(endedWithGates.gates).toEqual({ variax: true, powercab: 2, dt: 0 });
  });

  it("is undoable as one step per change and rejects fields it does not know", () => {
    const session = makeSession();
    ask(session, { name: "ends", value: { what: "set", tab: "variax", name: "model", value: 5 } });
    expect(ended(session).variax.model).toBe(5);
    ask(session, { name: "undo" });
    expect(ended(session).variax.model).toBeUndefined();
    const badPart = ask(session, { name: "ends", value: { what: "set", tab: "variax", name: "nope", value: 1 } });
    expect(badPart[0]).toMatchObject({ type: "notice" });
    const badTab = ask(session, { name: "ends", value: { what: "set", tab: "nope", name: "model", value: 1 } });
    expect(badTab[0]).toMatchObject({ type: "notice" });
    const badValue = ask(session, { name: "ends", value: { what: "set", tab: "variax", name: "model", value: "x" } });
    expect(badValue[0]).toMatchObject({ type: "notice" });
  });
});
