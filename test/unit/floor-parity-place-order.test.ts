import { describe, expect, it } from "vitest";

import {
  emptyPlace,
  isPlaceRef,
  isPresetFingerprint,
  isPresetPlace,
  placeFromRead,
  placeKey,
} from "../../src/domain/backend/floorplaces/place";
import { planInsert, planMove, type OrderPlan, type OrderSlot } from "../../src/domain/backend/floorplaces/placeOrder";
import { PlaceClipboard, staleSource } from "../../src/domain/backend/floorplaces/clipboard";
import { PlaceTickets } from "../../src/domain/backend/floorplaces/tickets";

function slotsOf(names: readonly string[], extra = 3): OrderSlot[] {
  return [
    ...names.map((name) => ({ state: "valid" as const, name })),
    ...Array.from({ length: extra }, () => ({ state: "empty" as const, name: "" })),
  ];
}

function planOf(plan: OrderPlan | string): OrderPlan {
  if (typeof plan === "string") throw new Error(plan);
  return plan;
}

/** Applies the write names to a copy of the names; the plan's writes are already in execution order. */
function appliedNames(slots: readonly OrderSlot[], plan: OrderPlan): string[] {
  const names = slots.map((slot) => slot.name);
  for (const write of plan.writes) names[write.to] = write.name;
  return names;
}

describe("stored-place DTO guards and builders", () => {
  const fingerprint = { length: 4096, saveCount: 2, contentSum: "abc" };

  it("accepts a zero-based place reference and rejects other shapes", () => {
    expect(isPlaceRef({ setlist: 0, number: 127 })).toBe(true);
    expect(isPlaceRef({ setlist: -1, number: 0 })).toBe(false);
    expect(isPlaceRef({ setlist: 0, number: 1.5 })).toBe(false);
    expect(isPlaceRef(null)).toBe(false);
  });

  it("accepts a complete fingerprint and a complete place record", () => {
    expect(isPresetFingerprint(fingerprint)).toBe(true);
    expect(isPresetFingerprint({ ...fingerprint, contentSum: "" })).toBe(false);
    expect(isPresetFingerprint({ length: 1, saveCount: 1 })).toBe(false);
    expect(isPresetPlace({ setlist: 0, number: 2, state: "valid", name: "Clean", fingerprint })).toBe(true);
    expect(isPresetPlace({ setlist: 0, number: 2, state: "odd", name: "Clean", fingerprint })).toBe(false);
    expect(isPresetPlace({ setlist: 0, number: 2, state: "valid", name: "Clean", fingerprint: null })).toBe(true);
    expect(isPresetPlace({ setlist: 0, number: 2, state: "valid", name: 4, fingerprint })).toBe(false);
  });

  it("builds empty and read records and keys them stably", () => {
    expect(placeKey({ setlist: 2, number: 7 })).toBe("2:7");
    expect(emptyPlace({ setlist: 2, number: 7 })).toEqual({
      setlist: 2,
      number: 7,
      state: "empty",
      name: "",
      fingerprint: null,
    });
    expect(placeFromRead({ setlist: 0, number: 1 }, { state: "empty", name: "ignored" }).state).toBe("empty");
    const read = placeFromRead(
      { setlist: 0, number: 1 },
      { state: "valid", name: "Clean", fingerprint, contentRef: "presets/0/1.hlx" },
    );
    expect(read).toEqual({
      setlist: 0,
      number: 1,
      state: "valid",
      name: "Clean",
      fingerprint,
      contentRef: "presets/0/1.hlx",
    });
    expect(() => placeFromRead({ setlist: 0, number: 1 }, { state: "valid", name: "Clean" })).toThrow();
  });
});

describe("stored-place insert and move ordering", () => {
  it("inserts a copy before a place and shifts everything behind it", () => {
    const slots = slotsOf(["A", "B", "C", "D", "E"]);
    const plan = planOf(planInsert(slots, 1, ["New"]));
    expect(appliedNames(slots, plan).slice(0, 6)).toEqual(["A", "New", "B", "C", "D", "E"]);
    expect(plan.writes.map((write) => write.to)).toEqual([5, 4, 3, 2, 1]);
    expect(plan.sources).toEqual(expect.arrayContaining([1, 2, 3, 4]));
    expect(plan.writes.at(-1)).toEqual({ to: 1, source: { kind: "copy", index: 0 }, name: "New" });
  });

  it("inserts after the last occupied place, uses an empty gap, and refuses a full setlist", () => {
    const slots = slotsOf(["A", "B", "C", "D", "E"]);
    expect(appliedNames(slots, planOf(planInsert(slots, 5, ["X"]))).slice(0, 6)).toEqual([
      "A",
      "B",
      "C",
      "D",
      "E",
      "X",
    ]);
    expect(appliedNames(slots, planOf(planInsert(slots, 7, ["Z"])))[7]).toBe("Z");
    const full = slotsOf(["A", "B", "C", "D", "E"], 0);
    expect(planInsert(full, 1, ["New"])).toMatch(/room/);
    expect(planInsert(full, 0, [])).toMatch(/Nothing/);
  });

  it("refuses to shift a damaged place and reports where it is", () => {
    const slots = slotsOf(["A", "B", "C", "D", "E"]);
    slots[2] = { state: "damaged", name: "Broken" };
    expect(planInsert(slots, 1, ["New"])).toMatch(/place 3 .*damaged/);
  });

  it("moves one place forwards and backwards with the expected final order", () => {
    const slots = slotsOf(["A", "B", "C", "D", "E"]);
    expect(appliedNames(slots, planOf(planMove(slots, [1], 4, false))).slice(0, 5)).toEqual(["A", "C", "D", "B", "E"]);
    expect(appliedNames(slots, planOf(planMove(slots, [1], 3, true))).slice(0, 5)).toEqual(["A", "C", "D", "B", "E"]);
    expect(appliedNames(slots, planOf(planMove(slots, [3], 1, false))).slice(0, 5)).toEqual(["A", "D", "B", "C", "E"]);
  });

  it("moves several places in ascending order and keeps unselected places in place", () => {
    const slots = slotsOf(["A", "B", "C", "D", "E"]);
    expect(appliedNames(slots, planOf(planMove(slots, [3, 1], 0, false))).slice(0, 5)).toEqual([
      "B",
      "D",
      "A",
      "C",
      "E",
    ]);
    const noop = planOf(planMove(slots, [1], 2, false));
    expect(noop.writes).toEqual([]);
  });

  it("rolls every changed place back from the touched list", () => {
    const slots = slotsOf(["A", "B", "C", "D", "E"]);
    const plan = planOf(planMove(slots, [1, 3], 4, true));
    const names = appliedNames(slots, plan);
    expect(names.slice(0, 5)).toEqual(["A", "C", "E", "B", "D"]);
    for (const index of plan.touched) names[index] = slots[index]?.name ?? "";
    expect(names.slice(0, 5)).toEqual(["A", "B", "C", "D", "E"]);
  });

  it("refuses to move unselected, damaged or out-of-range places", () => {
    const slots = slotsOf(["A", "B", "C", "D", "E"]);
    slots[4] = { state: "damaged", name: "Broken" };
    slots[5] = { state: "empty", name: "" };
    expect(planMove(slots, [4], 0, false)).toMatch(/healthy/);
    expect(planMove(slots, [5], 0, false)).toMatch(/healthy/);
    expect(planMove(slots, [1, 1], 0, false)).toMatch(/twice/);
    expect(planMove(slots, [1], 1, false)).toMatch(/next to itself/);
    expect(planMove(slots, [9], 0, false)).toMatch(/outside/);
    expect(planMove(slots, [], 0, false)).toMatch(/Nothing/);
  });

  it("takes copy names from the caller's snapshot, not from the source slots", () => {
    const slots = slotsOf(["A", "B", "C", "D", "E"]);
    const plan = planOf(planInsert(slots, 1, ["Snapshot One", "Snapshot Two"]));
    expect(plan.writes.filter((write) => write.source.kind === "copy").map((write) => write.name)).toEqual([
      "Snapshot Two",
      "Snapshot One",
    ]);
    expect(appliedNames(slots, plan).slice(0, 7)).toEqual(["A", "Snapshot One", "Snapshot Two", "B", "C", "D", "E"]);
  });
});

describe("stored-place ask tickets", () => {
  it("runs a pending operation only for its own ticket, once", () => {
    const tickets = new PlaceTickets<number>();
    const ticket = tickets.ask({ title: "Replace?", lines: ["Place 0:0"], button: "Replace" }, () => 42);
    expect(ticket.id).toBeTruthy();
    expect(tickets.current()).toEqual({ ...ticket });
    expect(tickets.go("ticket-nope")).toBeNull();
    expect(tickets.go(ticket.id)).toBe(42);
    expect(tickets.go(ticket.id)).toBeNull();
    expect(tickets.current()).toBeNull();
  });

  it("voids the pending ticket on cancel and when a newer ask replaces it", () => {
    let runs = 0;
    const tickets = new PlaceTickets<number>();
    tickets.ask({ title: "One", lines: [], button: "OK" }, () => (runs += 1));
    expect(tickets.cancel()).toBe(true);
    expect(tickets.cancel()).toBe(false);
    expect(tickets.current()).toBeNull();
    const first = tickets.ask({ title: "One", lines: [], button: "OK" }, () => (runs += 10));
    const second = tickets.ask({ title: "Two", lines: ["x"], button: "Go" }, () => (runs += 100));
    expect(tickets.go(first.id)).toBeNull();
    expect(tickets.go(second.id)).toBe(100);
    expect(runs).toBe(100);
  });
});

describe("stored-preset copy clipboard", () => {
  const fingerprint = (contentSum: string) => ({ length: 100, saveCount: 1, contentSum });
  const held = {
    from: { setlist: 0, number: 1 },
    name: "Lead",
    fingerprint: fingerprint("a"),
    contentRef: "copies/lead.hlx",
  };

  it("holds the copy-time content and reports a source written since the copy", () => {
    const clipboard = new PlaceClipboard();
    expect(clipboard.peek()).toBeNull();
    clipboard.hold([held]);
    expect(clipboard.peek()).toEqual([held]);
    const current = new Map<string, { length: number; saveCount: number; contentSum: string } | null>([
      ["0:1", fingerprint("a")],
    ]);
    const lookUp = (place: { setlist: number; number: number }) =>
      current.get(`${place.setlist}:${place.number}`) ?? null;
    expect(staleSource(clipboard.peek() ?? [], lookUp)).toBeNull();
    current.set("0:1", fingerprint("b"));
    expect(staleSource(clipboard.peek() ?? [], lookUp)?.name).toBe("Lead");
    current.set("0:1", null);
    expect(staleSource(clipboard.peek() ?? [], lookUp)?.name).toBe("Lead");
  });

  it("replaces the held copy on the next copy and clears it on cancel", () => {
    const clipboard = new PlaceClipboard();
    clipboard.hold([held]);
    const next = { ...held, name: "Rhythm", contentRef: "copies/rhythm.hlx" };
    clipboard.hold([next]);
    expect(clipboard.peek()).toEqual([next]);
    clipboard.clear();
    expect(clipboard.peek()).toBeNull();
  });
});
