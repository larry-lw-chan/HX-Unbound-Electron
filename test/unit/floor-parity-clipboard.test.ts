import { describe, expect, it } from "vitest";

import { controlsFor, decode, forBlock } from "../../src/domain/backend/helix";
import { LiveSessionService } from "../../src/domain/backend/live";
import { FakeLiveEditor, liveCatalog, liveDefaults, liveSymbolEntries } from "./fixtures/liveSessionFixture";

function makeSession() {
  return new LiveSessionService(liveCatalog(), {
    editor: new FakeLiveEditor(),
    symbolEntries: liveSymbolEntries(),
    defaults: liveDefaults(),
  }) as LiveSessionService & { editor: FakeLiveEditor };
}
type Session = ReturnType<typeof makeSession>;
function ask(session: Session, request: unknown) {
  const answer = session.handle(request);
  if (!Array.isArray(answer)) throw new Error("the live session answered asynchronously");
  return answer;
}
function chainIds(session: Session, dsp = 0): string[] {
  return session.state.blocks
    .filter((block) => block.dsp === dsp && /^block\d+$/.test(block.id))
    .map((block) => block.id)
    .sort();
}
const at = (place: number) => ({ dsp: 0, lane: 0, place });

describe("block clipboard", () => {
  it("copies a block into an empty place and undo removes it again", () => {
    const session = makeSession();
    expect(chainIds(session)).toEqual(["block0", "block1"]);
    ask(session, { name: "edit", value: { what: "copy", at: at(0) } });
    ask(session, { name: "edit", value: { what: "paste", at: at(2) } });
    expect(chainIds(session)).toEqual(["block0", "block1", "block2"]);
    const pasted = session.state.blocks.find((block) => block.id === "block2");
    expect(pasted?.model).toBe("HD2_AmpTest");
    ask(session, { name: "undo" });
    expect(chainIds(session)).toEqual(["block0", "block1"]);
  });

  it("cuts a block and pasteBefore shifts the following block to the right", () => {
    const session = makeSession();
    ask(session, { name: "edit", value: { what: "cut", at: at(0) } });
    expect(chainIds(session)).toEqual(["block1"]);
    ask(session, { name: "edit", value: { what: "copy", at: at(1) } });
    ask(session, { name: "edit", value: { what: "pasteBefore", at: at(1) } });
    expect(chainIds(session)).toEqual(["block1", "block2"]);
    expect(session.state.blocks.find((block) => block.id === "block2")?.model).toBe("HD2_DelayTransistorTape");
  });

  it("clears every block as one undo step and refuses to paste into a taken place", () => {
    const session = makeSession();
    ask(session, { name: "edit", value: { what: "copy", at: at(0) } });
    const taken = ask(session, { name: "edit", value: { what: "paste", at: at(1) } });
    expect(taken[0]).toMatchObject({ type: "notice", text: expect.stringContaining("taken") });
    ask(session, { name: "edit", value: { what: "clearAll" } });
    expect(chainIds(session)).toEqual([]);
    ask(session, { name: "undo" });
    expect(chainIds(session)).toEqual(["block0", "block1"]);
  });
});

describe("bus settings clipboard", () => {
  it("copies a bus's settings onto the same kind of bus and refuses a different kind", () => {
    const session = makeSession();
    const bus = (dsp: number, id: string) => session.state.blocks.find((block) => block.dsp === dsp && block.id === id);
    expect(bus(1, "inputA")?.values).toEqual({});
    ask(session, { name: "edit", value: { what: "copyBus", at: { dsp: 0, id: "inputA" } } });
    ask(session, { name: "edit", value: { what: "pasteBus", at: { dsp: 1, id: "inputA" } } });
    expect(bus(1, "inputA")?.values).toEqual(bus(0, "inputA")?.values);
    const refused = ask(session, { name: "edit", value: { what: "pasteBus", at: { dsp: 1, id: "outputA" } } });
    expect(refused[0]).toMatchObject({ type: "notice", text: expect.stringContaining("same kind") });
  });
});

describe("block assignment clearing", () => {
  it("clears the selected block's controller and bypass assignments as one undo step", () => {
    const session = makeSession();
    ask(session, { name: "assign", value: { field: "controller", key: "Drive", value: 18 } });
    ask(session, { name: "assign", value: { field: "fsIndex", value: 2 } });
    const sections = () => decode(session.editor.writes[session.editor.writes.length - 1]!).sections;

    expect(controlsFor(sections(), 0, 1, 2).get(0)?.controller).toBe(18);
    expect(forBlock(sections(), 1).some((item) => item.kind === "bypass")).toBe(true);

    ask(session, { name: "edit", value: { what: "clearAssignments" } });
    expect(controlsFor(sections(), 0, 1, 2).get(0)?.controller).toBe(0);
    expect(forBlock(sections(), 1).filter((item) => item.kind === "bypass")).toEqual([]);

    ask(session, { name: "undo" });
    expect(controlsFor(sections(), 0, 1, 2).get(0)?.controller).toBe(18);
    expect(forBlock(sections(), 1).some((item) => item.kind === "bypass")).toBe(true);
  });
});
