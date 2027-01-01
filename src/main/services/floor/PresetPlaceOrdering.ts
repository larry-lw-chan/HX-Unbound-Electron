// Executes an insert/move order plan through the fingerprint write guard: source content is read
// once, the highest affected place is written first, and a failed write puts every already written
// place back. Kept content of replaced places is written before the first write.

import type { PresetFingerprint, PresetPlace } from "../../../shared/types/floorPlaces";
import type { OrderPlan } from "../../../domain/backend/floorplaces/placeOrder";
import type { FloorWriteGuard } from "./FloorWriteGuard";
import type { PresetPlacePort } from "./PresetPlaceService";
import type { ReplacedContentStore } from "./ReplacedContentStore";

export interface OrderRunOptions {
  port: PresetPlacePort;
  guard: FloorWriteGuard;
  replaced: ReplacedContentStore;
  setlist: number;
  /** The places the plan was made from, in number order. */
  slots: readonly PresetPlace[];
  plan: OrderPlan;
  /** Content references of the copied presets, in the clipboard order. */
  copies: readonly string[];
}

export interface OrderRunResult {
  confirmed: boolean;
  text: string;
}

interface Original {
  name: string;
  contentRef: string | null;
}

/** Remembers the content of one affected place before any write touches it. */
async function remember(
  options: OrderRunOptions,
  to: number,
  originals: Map<number, Original>,
): Promise<string | null> {
  const slot = options.slots[to];
  if (!slot || slot.state === "empty") {
    originals.set(to, { name: "", contentRef: null });
    return null;
  }
  if (slot.state !== "valid") return `The place ${to + 1} is damaged or unreadable.`;
  const bytes = await options.port.readContent({ setlist: options.setlist, number: to });
  if (!bytes) return `The preset at place ${to + 1} could not be read.`;
  let contentRef: string;
  try {
    contentRef = await options.port.storeContent(slot.name, bytes);
    await options.replaced.keep("preset", slot.name, bytes);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  originals.set(to, { name: slot.name, contentRef });
  return null;
}

/** Puts every written place back to what it held before the operation, newest first. */
async function restore(
  options: OrderRunOptions,
  written: readonly { to: number; fingerprint: PresetFingerprint | null }[],
  originals: ReadonlyMap<number, Original>,
): Promise<string> {
  const problems: string[] = [];
  for (const item of [...written].reverse()) {
    const original = originals.get(item.to);
    if (!original) continue;
    if (original.contentRef === null) {
      problems.push(`place ${item.to + 1} was empty and could not be cleared again`);
      continue;
    }
    const outcome = await options.guard.write(
      { setlist: options.setlist, number: item.to },
      item.fingerprint,
      original.name,
      original.contentRef,
    );
    if (outcome.result !== "confirmed") problems.push(`place ${item.to + 1} could not be put back`);
  }
  return problems.length ? ` Not put back: ${problems.join("; ")}.` : " Everything was put back.";
}

/** Runs an order plan, returning the confirmed outcome or the refusal with what was rolled back. */
export async function runOrder(options: OrderRunOptions): Promise<OrderRunResult> {
  const sourceRefs = new Map<number, string>();
  for (const number of options.plan.sources) {
    const bytes = await options.port.readContent({ setlist: options.setlist, number });
    if (!bytes)
      return { confirmed: false, text: `The preset at place ${number + 1} could not be read; nothing was written.` };
    sourceRefs.set(number, await options.port.storeContent(options.slots[number]?.name ?? "preset", bytes));
  }
  const originals = new Map<number, Original>();
  for (const to of options.plan.touched) {
    const problem = await remember(options, to, originals);
    if (problem) return { confirmed: false, text: `${problem} Nothing was written.` };
  }
  const written: { to: number; fingerprint: PresetFingerprint | null }[] = [];
  for (const write of options.plan.writes) {
    const contentRef =
      write.source.kind === "copy" ? options.copies[write.source.index] : sourceRefs.get(write.source.number);
    if (!contentRef) {
      const rollback = await restore(options, written, originals);
      return { confirmed: false, text: `A preset had no content to write.${rollback}` };
    }
    const outcome = await options.guard.write(
      { setlist: options.setlist, number: write.to },
      options.slots[write.to]?.fingerprint ?? null,
      write.name,
      contentRef,
    );
    if (outcome.result !== "confirmed") {
      const rollback = await restore(options, written, originals);
      return { confirmed: false, text: `${outcome.reason}${rollback}` };
    }
    written.push({ to: write.to, fingerprint: outcome.readBack.fingerprint });
  }
  return { confirmed: true, text: `Wrote ${written.length} place${written.length === 1 ? "" : "s"}.` };
}
