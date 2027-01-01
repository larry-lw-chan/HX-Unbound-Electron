// Bus settings clipboard: copy the settings of an input, output, split or mixer and paste them onto
// the same kind of bus (another DSP, or the same one) as one undoable edit-buffer step. Pasting onto
// a different kind of bus is refused before anything is written.

import type { ServerMessage } from "../../../shared/protocol/messages";
import { grid } from "../helix/helixBlob";
import { isRecord } from "../catalog/catalogRecord";
import { entryOf } from "./liveBlobRead";
import type { WireMap } from "../helix/wireTypes";
import type { LiveHost } from "./liveTypes";

/** Grid indexes of the A-lane and shared bus blocks. */
const BUS_INDEX: Readonly<Record<string, number>> = { inputA: 0, outputA: 9, split: 10, join: 19 };

/** The kind a bus id belongs to; only the same kind may take a paste. */
const BUS_KIND: Readonly<Record<string, string>> = {
  inputA: "input",
  outputA: "output",
  split: "split",
  join: "mixer",
};

interface HeldBus {
  kind: string;
  entry: WireMap;
}

const clips = new WeakMap<LiveHost, HeldBus>();

/** Resolves a `{dsp, id}` bus reference to its block, grid index and kind. */
function busAt(host: LiveHost, at: unknown): { dsp: number; index: number; kind: string } | null {
  if (!isRecord(at)) return null;
  const dsp = at.dsp;
  const id = at.id;
  if ((dsp !== 0 && dsp !== 1) || typeof id !== "string" || !(id in BUS_INDEX)) return null;
  if (!host.findBlock({ dsp, id }, false)) return null;
  return { dsp, index: BUS_INDEX[id] as number, kind: BUS_KIND[id] as string };
}

/** Copies the bus settings at the given bus reference. */
function copyBusAction(host: LiveHost, value: unknown): ServerMessage[] {
  const at = busAt(host, value);
  if (!at) return host.notice("That is not an input, output, split or mixer.");
  const block = host.findBlock({ dsp: at.dsp, id: isRecord(value) ? value.id : "" }, false);
  const entry = block ? entryOf(host.sections, block) : null;
  if (!(entry instanceof Map)) return host.notice("That bus has no settings to copy.");
  clips.set(host, { kind: at.kind, entry: structuredClone(entry as WireMap) });
  return host.notice("Copied the bus settings.");
}

/** Pastes the held bus settings onto a bus of the same kind. */
function pasteBusAction(host: LiveHost, value: unknown): ServerMessage[] {
  const at = busAt(host, value);
  const held = clips.get(host);
  if (!held) return host.notice("Copy a bus first.");
  if (!at) return host.notice("That is not an input, output, split or mixer.");
  if (at.kind !== held.kind) return host.notice("Bus settings can only be pasted onto the same kind of bus.");
  const previous = host.blob;
  grid(host.sections, at.dsp)[at.index] = structuredClone(held.entry);
  host.state.blocks = host.deviceBlocks();
  host.commitBlob(previous);
  host.refresh();
  return host.messages();
}

/** Answers the bus clipboard actions (`copyBus` / `pasteBus`). */
export function busClipAction(host: LiveHost, value: unknown): ServerMessage[] | undefined {
  if (!isRecord(value) || typeof value.what !== "string") return undefined;
  if (value.what === "copyBus") return copyBusAction(host, value.at);
  if (value.what === "pasteBus") return pasteBusAction(host, value.at);
  return undefined;
}
