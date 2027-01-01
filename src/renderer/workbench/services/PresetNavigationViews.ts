// Pure view-model builders for preset navigation: the bar, transport, snapshots, lists, drawer and whole-setlist grid.

import type { ServerSnapshot } from "./ServerSnapshotStore";

export { isBlank, number3 } from "./PresetNavigationViewShared";
export { buildPresetList } from "./PresetNavigationListView";
export { buildPresetDrawer } from "./PresetNavigationDrawerView";
export { buildPresetGrid } from "./PresetNavigationGridView";
type State = NonNullable<ServerSnapshot["state"]>;

export interface PresetBarInput {
  state: State;
  listed: boolean;
  number: string;
  name: string;
  nameTitle: string;
  setlist: string;
  edited: boolean;
}

/** Builds the preset bar. */
export function buildPresetBar(input: PresetBarInput): Record<string, unknown> {
  return {
    hasPreset: !!input.state.preset,
    listed: input.listed,
    number: input.number,
    name: input.name,
    nameTitle: input.nameTitle,
    setlist: input.setlist,
    edited: input.edited,
  };
}

/** Builds the transport model. */
export function buildTransportModel(
  state: State,
  can: { undo?: boolean; redo?: boolean },
  undoBusy: boolean,
  redoBusy: boolean,
): Record<string, unknown> {
  return {
    undoDisabled: !can.undo,
    redoDisabled: !can.redo,
    undoBusy,
    redoBusy,
    tempo: typeof state.tempo === "number" ? state.tempo.toFixed(1) : null,
  };
}

/** Builds the snapshots model. */
export function buildSnapshotsModel(
  state: State,
  snapGroup: number | null,
  snapshotName: (index: number, saved: string) => string,
): Record<string, unknown> {
  const names = Array.isArray(state.snapshots) ? (state.snapshots as unknown as string[]) : [];
  const colours = Array.isArray(state.snapshotColours) ? (state.snapshotColours as (number | null)[]) : [];
  const on = Number.isInteger(state.snapshot) ? (state.snapshot as number) : -1;
  const group = snapGroup ?? (on >= 4 ? 1 : 0);
  const first = group * 4;
  return {
    hidden: !names.length,
    group,
    items: names.slice(first, first + 4).map((saved, i) => {
      const index = first + i;
      const name = snapshotName(index, saved);
      return { index, name: name || "Snapshot " + (index + 1), on: index === on, colour: colours[index] ?? null };
    }),
    more: names.length > 4,
    otherLabel: group ? "1–4" : "5–" + Math.min(8, names.length),
    otherTitle: "Show snapshots " + (group ? "1 to 4" : "5 to " + Math.min(8, names.length)),
  };
}
