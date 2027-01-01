// Snapshot clipboard: copy a snapshot's parameter values and block-enabled rows and paste them onto
// another snapshot as one undoable edit-buffer step.

import type { ServerMessage } from "../../../shared/protocol/messages";
import { SECTION_DSP } from "../helix/helixBlob";
import { GRID_SIZE } from "../helix/helixBlob";
import {
  setSnapshotColour,
  setSnapshotEnabled,
  setSnapshotValue,
  snapshotEnabled,
  snapshotValues,
} from "../helix/helixSnapshots";
import { isRecord } from "../catalog/catalogRecord";
import type { LiveHost } from "./liveTypes";

interface SnapshotClip {
  values: Map<number, unknown>;
  enabled: { dsp: number; index: number; enabled: boolean }[];
}

const clips = new WeakMap<LiveHost, SnapshotClip>();

/** Reads a snapshot number from a bare number or a snapshot object. */
function snapshotNumberOf(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (!isRecord(value)) return null;
  const index = value.index ?? value.snapshot;
  return typeof index === "number" && Number.isInteger(index) ? index : null;
}

/** The enabled-row state of one snapshot in one DSP grid. */
function enabledInDsp(host: LiveHost, index: number, dsp: number): SnapshotClip["enabled"] {
  const rows: SnapshotClip["enabled"] = [];
  for (let gridIndex = 0; gridIndex < GRID_SIZE; gridIndex += 1) {
    const state = snapshotEnabled(host.sections, index, dsp, gridIndex);
    if (state !== null) rows.push({ dsp, index: gridIndex, enabled: state });
  }
  return rows;
}

/** The enabled-row state of one snapshot across both DSP grids. */
function enabledRows(host: LiveHost, index: number): SnapshotClip["enabled"] {
  return SECTION_DSP.flatMap((dsp) => enabledInDsp(host, index, dsp));
}

/** Copies the snapshot's values and enabled rows into the per-session clipboard. */
function copySnapshotAction(host: LiveHost, value: unknown): ServerMessage[] {
  const index = snapshotNumberOf(value);
  if (index === null || index < 0 || index >= host.state.snapshots.length)
    return host.notice("The snapshot is not in the unit’s preset.");
  clips.set(host, { values: snapshotValues(host.sections, index), enabled: enabledRows(host, index) });
  return host.notice(`Copied snapshot ${index + 1}.`);
}

/** Replaces the target snapshot's values and enabled rows with the clipboard, as one undo step. */
function pasteSnapshotAction(host: LiveHost, value: unknown): ServerMessage[] {
  const index = snapshotNumberOf(value);
  if (index === null || index < 0 || index >= host.state.snapshots.length)
    return host.notice("The snapshot is not in the unit’s preset.");
  const clip = clips.get(host);
  if (!clip) return host.notice("Copy a snapshot first.");
  const previous = host.blob;
  for (const [row, item] of clip.values.entries()) setSnapshotValue(host.sections, index, row, item);
  for (const row of clip.enabled) setSnapshotEnabled(host.sections, index, row.dsp, row.index, row.enabled);
  host.commitBlob(previous);
  host.refresh();
  return host.messages();
}

/** Sets one snapshot's colour (0..11) as one undoable edit-buffer step. */
function colourSnapshotAction(host: LiveHost, value: unknown): ServerMessage[] {
  const index = snapshotNumberOf(value);
  if (index === null || index < 0 || index >= host.state.snapshots.length)
    return host.notice("The snapshot is not in the unit’s preset.");
  const colour = (value as { colour?: unknown }).colour;
  if (typeof colour !== "number") return host.notice("A snapshot colour is needed.");
  const previous = host.blob;
  if (!setSnapshotColour(host.sections, index, colour))
    return host.notice("That snapshot colour is not one of the Floor’s colours.");
  host.commitBlob(previous);
  host.refresh();
  return host.messages();
}

/** Answers the snapshot clipboard actions, or undefined for another family. */
export function snapshotClipAction(host: LiveHost, value: unknown): ServerMessage[] | undefined {
  if (!isRecord(value) || typeof value.what !== "string") return undefined;
  if (value.what === "copySnapshot") return copySnapshotAction(host, value.snapshot);
  if (value.what === "pasteSnapshot") return pasteSnapshotAction(host, value.snapshot);
  if (value.what === "colourSnapshot") return colourSnapshotAction(host, value);
  return undefined;
}
