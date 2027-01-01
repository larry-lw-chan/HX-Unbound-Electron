// Ordering for stored-place inserts and moves. A plan names the place writes the executor applies in
// order, the source slots it must snapshot before the first write, and the destinations it keeps for
// rollback. Damaged or unreadable places are never shifted or overwritten.

import type { PlaceState } from "../../../shared/types/floorPlaces";

/** What the planner knows about one place of a setlist, in slot order. */
export interface OrderSlot {
  state: PlaceState;
  name: string;
}

export type OrderSource = { kind: "slot"; number: number } | { kind: "copy"; index: number };

/** One write: place `source`'s content and name go to place `to`. */
export interface OrderWrite {
  to: number;
  source: OrderSource;
  name: string;
}

export interface OrderPlan {
  /** Writes in execution order: the highest affected destination first. */
  writes: OrderWrite[];
  /** Slots read as sources; the executor snapshots these before the first write. */
  sources: number[];
  /** Destinations written; the executor keeps their pre-operation content to roll back. */
  touched: number[];
}

/** Returns the last place that holds anything, or -1 for an all-empty setlist. */
function lastUsed(slots: readonly OrderSlot[]): number {
  let last = -1;
  for (const [index, slot] of slots.entries()) if (slot.state !== "empty") last = index;
  return last;
}

/** Names the first damaged or unreadable place in a range, or null when the range can be shifted. */
function blocked(slots: readonly OrderSlot[], start: number, end: number): string | null {
  for (let index = Math.max(0, start); index <= end && index < slots.length; index += 1) {
    const state = slots[index]?.state;
    if (state === "damaged" || state === "unreadable")
      return `The place ${index + 1} holds damaged content that cannot be shifted.`;
  }
  return null;
}

/** Returns the distinct source slot numbers a plan reads. */
function sourceSlots(writes: readonly OrderWrite[]): number[] {
  const found = new Set<number>();
  for (const write of writes) if (write.source.kind === "slot") found.add(write.source.number);
  return [...found];
}

/** Plans inserting copied presets so the place at `at` and everything after it shift by their count. */
export function planInsert(slots: readonly OrderSlot[], at: number, names: readonly string[]): OrderPlan | string {
  if (!Number.isInteger(at) || at < 0 || at > slots.length) return "The insertion place is outside the setlist.";
  if (names.length === 0) return "Nothing was copied, so nothing is inserted.";
  const last = lastUsed(slots);
  const end = last + names.length;
  if (end >= slots.length) return "There is not enough room after the last preset to insert these copies.";
  const damaged = blocked(slots, at, Math.max(last, at + names.length - 1));
  if (damaged) return damaged;
  const writes: OrderWrite[] = [];
  for (let index = last; index >= at; index -= 1) {
    writes.push({
      to: index + names.length,
      source: { kind: "slot", number: index },
      name: slots[index]?.name ?? "",
    });
  }
  for (let index = names.length - 1; index >= 0; index -= 1) {
    writes.push({ to: at + index, source: { kind: "copy", index }, name: names[index] ?? "" });
  }
  return { writes, sources: sourceSlots(writes), touched: writes.map((write) => write.to) };
}

/** Returns the order of original slot numbers after moving `from` to the place `at` (before or after). */
function movedOrder(slots: readonly OrderSlot[], from: readonly number[], at: number, after: boolean): number[] {
  const moving = new Set(from);
  const ref = at + (after ? 1 : 0);
  const insertAt = ref - from.filter((number) => number < ref).length;
  const remaining = slots.map((_, index) => index).filter((index) => !moving.has(index));
  return [...remaining.slice(0, insertAt), ...from, ...remaining.slice(insertAt)];
}

/** Plans moving one or more places to sit before or after the place `at`; the order is a rotation. */
export function planMove(
  slots: readonly OrderSlot[],
  from: readonly number[],
  at: number,
  after: boolean,
): OrderPlan | string {
  if (from.length === 0) return "Nothing was selected to move.";
  if (new Set(from).size !== from.length) return "A place is listed twice in the move.";
  if (from.some((number) => !Number.isInteger(number) || number < 0 || number >= slots.length))
    return "A moved place is outside the setlist.";
  if (!Number.isInteger(at) || at < 0 || at >= slots.length) return "The destination place is outside the setlist.";
  if (from.includes(at)) return "A preset cannot be moved next to itself.";
  for (const number of from) if (slots[number]?.state !== "valid") return "Only a healthy stored preset can be moved.";
  const order = movedOrder(
    slots,
    [...from].sort((a, b) => a - b),
    at,
    after,
  );
  const writes: OrderWrite[] = [];
  for (let to = 0; to < order.length; to += 1) {
    const source = order[to] as number;
    if (source === to) continue;
    writes.push({ to, source: { kind: "slot", number: source }, name: slots[source]?.name ?? "" });
  }
  writes.sort((a, b) => b.to - a.to);
  return { writes, sources: sourceSlots(writes), touched: writes.map((write) => write.to) };
}
