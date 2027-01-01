import { describe, expect, it } from "vitest";

import { decode } from "../../src/domain/backend/helix/helixBlob";
import { snapshotColour, snapshotValues } from "../../src/domain/backend/helix/helixSnapshots";
import { LiveSessionService } from "../../src/domain/backend/live";
import { FakeLiveEditor, liveCatalog, liveDefaults, liveSymbolEntries } from "./fixtures/liveSessionFixture";

function makeSession() {
  return new LiveSessionService(liveCatalog(), {
    editor: new FakeLiveEditor(),
    symbolEntries: liveSymbolEntries(),
    defaults: liveDefaults(),
  });
}

type Session = LiveSessionService & { editor: FakeLiveEditor };
function ask(session: Session, request: unknown) {
  const answer = session.handle(request);
  if (!Array.isArray(answer)) throw new Error("the live session answered asynchronously");
  return answer;
}
function lastSections(session: Session) {
  return decode(session.editor.writes[session.editor.writes.length - 1]!).sections;
}

describe("snapshot clipboard", () => {
  it("copies a snapshot's values onto another snapshot and one undo puts the target back", () => {
    const session = makeSession() as Session;
    ask(session, { name: "select", value: { dsp: 0, id: "block0" } });
    ask(session, { name: "snapValue", value: { dsp: 0, id: "block0", snapshot: 1, key: "Drive", value: 0.2 } });
    expect(snapshotValues(lastSections(session), 1).get(0)).toBeCloseTo(0.2);
    expect(snapshotValues(lastSections(session), 0).get(0)).toBeCloseTo(0.35);

    ask(session, { name: "edit", value: { what: "copySnapshot", snapshot: 1 } });
    ask(session, { name: "edit", value: { what: "pasteSnapshot", snapshot: 0 } });
    expect(snapshotValues(lastSections(session), 0).get(0)).toBeCloseTo(0.2);
    expect(snapshotValues(lastSections(session), 1).get(0)).toBeCloseTo(0.2);

    ask(session, { name: "undo" });
    expect(snapshotValues(lastSections(session), 0).get(0)).toBeCloseTo(0.35);
  });

  it("refuses a paste before anything was copied", () => {
    const session = makeSession() as Session;
    const answer = ask(session, { name: "edit", value: { what: "pasteSnapshot", snapshot: 0 } });
    expect(answer[0]).toMatchObject({ type: "notice", text: expect.stringContaining("Copy a snapshot first") });
  });
});

describe("snapshot colour", () => {
  it("sets one snapshot's colour (0..11) as one undoable edit step", () => {
    const session = makeSession() as Session;
    ask(session, { name: "edit", value: { what: "colourSnapshot", snapshot: 0, colour: 5 } });
    expect(snapshotColour(lastSections(session), 0)).toBe(5);
    ask(session, { name: "undo" });
    expect(snapshotColour(lastSections(session), 0)).not.toBe(5);
    const bad = ask(session, { name: "edit", value: { what: "colourSnapshot", snapshot: 0, colour: 12 } });
    expect(bad[0]).toMatchObject({ type: "notice" });
  });
});
