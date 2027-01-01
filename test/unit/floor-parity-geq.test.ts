import { describe, expect, it } from "vitest";

import { LiveSessionService } from "../../src/domain/backend/live";
import { classifySetting } from "../../src/domain/backend/floorplaces/restorableSettings";
import type { GlobalEqState } from "../../src/shared/types/floorAux";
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
function geq(session: Session, value: unknown) {
  return ask(session, { name: "geq", value }) as unknown as { type: string; geq: GlobalEqState }[];
}
function state(session: Session): GlobalEqState {
  return session.state.globalEq as GlobalEqState;
}
function noticeText(messages: unknown[]): string {
  return (messages[0] as { text?: string } | undefined)?.text ?? "";
}

describe("global eq", () => {
  it("reads the defaults and edits on, mid gain and a band with undo and redo", () => {
    const session = makeSession();
    const read = geq(session, { what: "read" });
    expect(read[0]?.type).toBe("geq");
    expect(read[0]?.geq).toMatchObject({ on: false, midGain: 0, midGainMost: 12 });
    expect(read[0]?.geq.values).toHaveLength(5);

    geq(session, { what: "on", value: true });
    geq(session, { what: "midGain", value: 3 });
    geq(session, { what: "value", band: 2, value: 4.5 });
    expect(state(session)).toMatchObject({ on: true, midGain: 3 });
    expect(state(session).values[2]).toBe(4.5);

    geq(session, { what: "undo" });
    expect(state(session).values[2]).toBe(0);
    expect(state(session).midGain).toBe(3);
    geq(session, { what: "redo" });
    expect(state(session).values[2]).toBe(4.5);
  });

  it("refuses an out-of-range gain or unknown band without changing the state", () => {
    const session = makeSession();
    geq(session, { what: "read" });
    expect(noticeText(geq(session, { what: "midGain", value: 99 }))).toContain("between");
    expect(noticeText(geq(session, { what: "value", band: 9, value: 1 }))).toContain("not in the Floor");
    expect(noticeText(geq(session, { what: "value", band: 0, value: 99 }))).toContain("between -12 and 12");
    expect(state(session)).toMatchObject({ on: false, midGain: 0 });
    expect(state(session).values).toEqual([0, 0, 0, 0, 0]);
  });

  it("drops undo and redo on save and then reports nothing to undo", () => {
    const session = makeSession();
    geq(session, { what: "read" });
    geq(session, { what: "on", value: true });
    geq(session, { what: "save" });
    expect(noticeText(geq(session, { what: "undo" }))).toContain("nothing to undo");
    expect(state(session).on).toBe(true);
  });

  it("keeps the Global EQ in the restorable settings classification", () => {
    expect(classifySetting(203, true)).toEqual({ write: true, value: true });
    expect(classifySetting(192, -3)).toEqual({ write: true, value: -3 });
    expect(classifySetting(192, 15)).toEqual({ write: false, disposition: "out-of-range" });
  });
});
