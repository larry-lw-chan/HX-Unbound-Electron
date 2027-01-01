import { describe, expect, it } from "vitest";

import { LiveSessionService } from "../../src/domain/backend/live";
import type { FavouritesView } from "../../src/shared/types/floorAux";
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
function favourites(session: Session, value: unknown) {
  return ask(session, { name: "favourites", value }) as unknown as { type: string; favourites: FavouritesView }[];
}
function state(session: Session): FavouritesView {
  return session.state.favourites as FavouritesView;
}
function noticeText(messages: unknown[]): string {
  return (messages[0] as { text?: string } | undefined)?.text ?? "";
}
function save(session: Session, name: string, block: Record<string, unknown>) {
  return favourites(session, { what: "save", new: { name }, block });
}
const delayBlock = { model: "HD2_DelayTransistorTape", symbol: "HD2_DelayTransistorTape" };

describe("favorites", () => {
  it("saves shown blocks as favourites and renames, moves and sorts them", () => {
    const session = makeSession();
    expect(favourites(session, { what: "read" })[0]?.favourites.list).toEqual([]);
    save(session, "Zeta", delayBlock);
    save(session, "Alpha", { model: "HD2_AmpTest", symbol: "HD2_AmpTest" });
    save(session, "Middle", { model: "HD2_ReverbPlate", symbol: "HD2_ReverbPlate" });
    expect(state(session).list.map((item) => item.name)).toEqual(["Zeta", "Alpha", "Middle"]);
    expect(state(session).list.map((item) => item.number)).toEqual([1, 2, 3]);

    favourites(session, { what: "rename", number: 1, name: "Zeta", new: "Omega" });
    expect(state(session).list[0]?.name).toBe("Omega");

    favourites(session, { what: "sort", by: "name" });
    expect(state(session).list.map((item) => item.name)).toEqual(["Alpha", "Middle", "Omega"]);

    favourites(session, { what: "move", number: 2, name: "Alpha", by: 1 });
    expect(state(session).list.map((item) => item.name)).toEqual(["Middle", "Alpha", "Omega"]);
  });

  it("places a favourite's block in the first empty place as one undo step", () => {
    const session = makeSession();
    save(session, "Lead Delay", { ...delayBlock, values: { Mix: 0.42 } });
    favourites(session, { what: "use", number: 1, name: "Lead Delay" });
    const placed = session.state.blocks.find((block) => block.id === "block2");
    expect(placed?.model).toBe("HD2_DelayTransistorTape");
    expect(placed?.values?.Mix).toBeCloseTo(0.42);

    ask(session, { name: "undo" });
    expect(session.state.blocks.some((block) => block.id === "block2")).toBe(false);
  });

  it("copies and pastes a favourite and deletes only what was shown", () => {
    const session = makeSession();
    save(session, "Zeta", delayBlock);
    save(session, "Alpha", delayBlock);
    save(session, "Middle", delayBlock);

    favourites(session, { what: "copy", number: 1, name: "Zeta" });
    expect(state(session).copied).toBe("Zeta");
    favourites(session, { what: "paste" });
    expect(state(session).list.map((item) => item.name)).toEqual(["Zeta", "Alpha", "Middle", "Zeta"]);
    expect(state(session).list[3]?.number).toBe(4);

    const wrongName = favourites(session, { what: "delete", number: 2, name: "Nope" });
    expect(noticeText(wrongName)).toContain("no longer");
    expect(state(session).list).toHaveLength(4);

    const semi = favourites(session, {
      what: "delete",
      several: [
        { number: 2, name: "Alpha" },
        { number: 3, name: "Nope" },
      ],
    });
    expect(noticeText(semi)).toContain("no longer");
    expect(state(session).list).toHaveLength(4);

    const batch = favourites(session, {
      what: "delete",
      several: [
        { number: 2, name: "Alpha" },
        { number: 3, name: "Middle" },
      ],
    });
    expect(noticeText(batch)).toContain("Deleted 2 favourites");
    expect(state(session).list.map((item) => item.name)).toEqual(["Zeta", "Zeta"]);
  });

  it("imports favourites at the next free numbers", () => {
    const session = makeSession();
    save(session, "Lead", delayBlock);
    const answer = favourites(session, {
      what: "import",
      favourites: [
        { number: 1, name: "Imported Amp", symbol: "HD2_AmpTest", block: { "@model": "HD2_AmpTest" } },
        { number: 2, name: "Imported Echo", symbol: "HD2_DelayTransistorTape" },
      ],
    });
    expect(noticeText(answer)).toContain("2 favourites added");
    expect(state(session).list.map((item) => item.number)).toEqual([1, 2, 3]);
    expect(state(session).list.map((item) => item.name)).toEqual(["Lead", "Imported Amp", "Imported Echo"]);
  });

  it("caps the list at 128 favourites", () => {
    const session = makeSession();
    favourites(session, { what: "read" });
    for (let number = 1; number <= 128; number += 1) {
      state(session).list.push({ number, name: `Fav ${number}`, category: "amp" });
    }
    expect(noticeText(save(session, "Overflow", delayBlock))).toContain("full");
    expect(state(session).list).toHaveLength(128);
  });
});
