import { describe, expect, it } from "vitest";

import { LiveSessionService } from "../../src/domain/backend/live";
import type { CommandCenterView } from "../../src/shared/types/floorAux";
import type { CommandCenterState } from "../../src/domain/backend/flooraux/commandCenter";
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
function cc(session: Session, value: unknown) {
  return ask(session, { name: "commandCenter", value }) as unknown as {
    type: string;
    commandCenter: CommandCenterView;
  }[];
}
function state(session: Session): CommandCenterState {
  return session.state.commandCenter as CommandCenterState;
}
function noticeText(messages: unknown[]): string {
  return (messages[0] as { text?: string } | undefined)?.text ?? "";
}

describe("command center", () => {
  it("reads the 24 positions and edits type, value, label and colour with undo and redo", () => {
    const session = makeSession();
    const read = cc(session, { what: "read" });
    expect(read[0]?.type).toBe("commandCenter");
    expect(read[0]?.commandCenter.sources).toHaveLength(24);
    expect(read[0]?.commandCenter.sources[0]).toMatchObject({ index: 1, source: 1, type: 0 });

    cc(session, { what: "type", source: 1, value: 4 });
    cc(session, { what: "value", source: 1, value: 127 });
    cc(session, { what: "label", source: 1, value: "Lead" });
    cc(session, { what: "colour", source: 1, value: "Red" });
    expect(state(session).positions[0]).toMatchObject({ type: 4, value: 127, label: "Lead", colour: "Red" });

    cc(session, { what: "undo" });
    expect(state(session).positions[0]?.colour).toBe("");
    expect(state(session).positions[0]?.label).toBe("Lead");
    cc(session, { what: "redo" });
    expect(state(session).positions[0]?.colour).toBe("Red");
  });

  it("keeps a read-only value read-only and refuses a value outside the offered range", () => {
    const session = makeSession();
    cc(session, { what: "read" });
    state(session).positions[1]!.readOnly = true;
    const refused = cc(session, { what: "value", source: 2, value: 5 });
    expect(noticeText(refused)).toContain("read-only");
    expect(state(session).positions[1]?.value).toBeUndefined();

    state(session).positions[2]!.values = [
      { number: 1, name: "One", value: 1, lo: 1, hi: 1 },
      { number: 2, name: "Two", value: 2, lo: 2, hi: 2 },
    ];
    const outside = cc(session, { what: "value", source: 3, value: 9 });
    expect(noticeText(outside)).toContain("not offered");
    cc(session, { what: "value", source: 3, value: 2 });
    expect(state(session).positions[2]?.value).toBe(2);
  });

  it("copies, pastes and clears all positions as single undo steps", () => {
    const session = makeSession();
    cc(session, { what: "read" });
    cc(session, { what: "type", source: 1, value: 4 });
    cc(session, { what: "value", source: 1, value: 12 });
    cc(session, { what: "label", source: 1, value: "Lead" });

    const copied = cc(session, { what: "copyAll" });
    expect(copied[0]?.commandCenter.copiedAll).toBe(true);
    cc(session, { what: "clearAll" });
    expect(state(session).positions[0]).toMatchObject({ type: 0, label: "" });
    cc(session, { what: "undo" });
    expect(state(session).positions[0]).toMatchObject({ type: 4, value: 12, label: "Lead" });

    cc(session, { what: "clearAll" });
    cc(session, { what: "pasteAll" });
    expect(state(session).positions[0]).toMatchObject({ type: 4, value: 12, label: "Lead" });
    cc(session, { what: "undo" });
    expect(state(session).positions[0]?.type).toBe(0);
  });

  it("drops undo and redo on save and then reports nothing to undo", () => {
    const session = makeSession();
    cc(session, { what: "read" });
    cc(session, { what: "label", source: 1, value: "Lead" });
    cc(session, { what: "save" });
    expect(noticeText(cc(session, { what: "undo" }))).toContain("nothing to undo");
    expect(state(session).positions[0]?.label).toBe("Lead");
  });
});
