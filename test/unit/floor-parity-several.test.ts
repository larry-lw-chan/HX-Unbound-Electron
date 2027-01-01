import { describe, expect, it } from "vitest";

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
const block = (place: number) => ({ dsp: 0, lane: 0, place });
const enabled = (session: Session, id: string) => session.state.blocks.find((item) => item.id === id)?.enabled;

describe("multi-block selection", () => {
  it("selects chain positions and bypasses every selected block as one undo step", () => {
    const session = makeSession();
    ask(session, { name: "several", value: { what: "select", blocks: [block(0), block(1)] } });
    expect(session.state.several).toEqual([
      { dsp: 0, id: "block0" },
      { dsp: 0, id: "block1" },
    ]);
    expect(enabled(session, "block0")).toBe(true);
    expect(enabled(session, "block1")).toBe(false);
    ask(session, { name: "several", value: { what: "bypass", blocks: [block(0), block(1)] } });
    expect(enabled(session, "block0")).toBe(false);
    expect(enabled(session, "block1")).toBe(true);
    ask(session, { name: "undo" });
    expect(enabled(session, "block0")).toBe(true);
    expect(enabled(session, "block1")).toBe(false);
  });

  it("removes several blocks at once, and refuses a selection that includes an endpoint", () => {
    const session = makeSession();
    const refused = ask(session, {
      name: "several",
      value: { what: "remove", blocks: [block(0), { dsp: 0, id: "inputA" }] },
    });
    expect(refused[0]).toMatchObject({ type: "notice", text: expect.stringContaining("chain blocks") });
    expect(session.state.blocks.some((item) => item.id === "block0")).toBe(true);

    ask(session, { name: "several", value: { what: "remove", blocks: [block(0), block(1)] } });
    expect(session.state.blocks.some((item) => item.id === "block0")).toBe(false);
    expect(session.state.blocks.some((item) => item.id === "block1")).toBe(false);
    ask(session, { name: "undo" });
    expect(session.state.blocks.some((item) => item.id === "block0")).toBe(true);
  });

  it("refuses bypassing a block that has no bypass, without changing any block", () => {
    const session = makeSession();
    const refused = ask(session, {
      name: "several",
      value: { what: "bypass", blocks: [block(0), { dsp: 0, id: "inputA" }] },
    });
    expect(refused[0]).toMatchObject({ type: "notice", text: expect.stringContaining("no bypass") });
    expect(enabled(session, "block0")).toBe(true);
  });
});
