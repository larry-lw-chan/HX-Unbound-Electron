import { describe, expect, it } from "vitest";

import {
  changedHereOf,
  lookingAtOf,
  loadedPresetsOf,
  namesInOf,
  pendingHereOf,
  pendingRowOf,
  pinnedInOf,
  presetListAtOf,
  presetShownNameOf,
  presetWordOf,
  setlistNameOf,
  setlistNamesOf,
  setlistOfState,
  shownSetlistOf,
  unsavedOf,
} from "../../src/renderer/workbench/services/PresetNavigationHelpers";
import {
  buildPresetBar,
  buildSnapshotsModel,
  buildTransportModel,
  isBlank,
  number3,
} from "../../src/renderer/workbench/services/PresetNavigationViews";
import { buildPresetList } from "../../src/renderer/workbench/services/PresetNavigationListView";
import type { PresetListInput } from "../../src/renderer/workbench/services/PresetNavigationListView";
import { buildPresetDrawer } from "../../src/renderer/workbench/services/PresetNavigationDrawerView";
import type { PresetDrawerInput } from "../../src/renderer/workbench/services/PresetNavigationDrawerView";
import { buildPresetGrid } from "../../src/renderer/workbench/services/PresetNavigationGridView";
import type { PresetGridInput } from "../../src/renderer/workbench/services/PresetNavigationGridView";
import type { PresetNavigationDeps } from "../../src/renderer/workbench/services/PresetNavigationTypes";
import { ampBlock, delayBlock, viewFacts } from "./fixtures/workbenchView";
import type { Block } from "../../src/shared/types/preset";

function stateWith(patch: Record<string, unknown> = {}) {
  const { facts, server } = viewFacts({
    blocks: [ampBlock, delayBlock],
    selected: { dsp: 0, id: "block1" },
    preset: { setlist: 2, number: 5, name: "Loaded" },
    snapshots: ["One", "", "Three", "Four", "Five", "", "Seven", "Eight"],
    snapshot: 1,
    dsp: { 0: { used: 15, budget: 60 } },
  });
  const state = server.state as unknown as Record<string, unknown>;
  state.setlists = { names: ["Bank A", "Bank B", "Bank C"] };
  state.presets = ["Zero", "One", "Two", "Three", "Four", "Loaded"];
  state.looking = { setlist: 1, state: "ok", names: ["Looked A", "Looked B"] };
  Object.assign(state, patch);
  return { facts, server, state: server.state! };
}

function listInput(patch: Partial<PresetListInput> = {}): PresetListInput {
  return {
    names: ["Zero", "One", "Two", "Three", "Four", "Loaded"],
    lists: ["Bank A", "Bank B", "Bank C"],
    shown: 2,
    setlistOf: 2,
    at: 5,
    top: [0, 3],
    read: { state: "ok", names: ["Zero", "One", "Two", "Three", "Four", "Loaded"] },
    seenNames: { 0: ["A", "B", "New Preset"], 1: [], 2: ["C", "New Preset"] },
    left: 120,
    pendingRow: (index, names) => String(names[index]),
    setlistName: (index) => (index === null || index === undefined ? "" : "Set " + index),
    ...patch,
  };
}

describe("preset navigation helpers", () => {
  it("reads names, words and the loaded preset out of the snapshot", () => {
    const { state } = stateWith();
    const s = state as never;
    expect(presetWordOf(s)).toBe("2:5");
    expect(presetWordOf({ preset: null } as never)).toBe("");
    expect(pendingHereOf({ key: "2:5", name: "New" }, "2:5")).toEqual({ key: "2:5", name: "New" });
    expect(pendingHereOf({ key: "2:5", name: "New" }, "2:4")).toBeNull();
    expect(pendingHereOf(null, "2:5")).toBeNull();
    expect(presetShownNameOf(s, null)).toBe("Loaded");
    expect(presetShownNameOf(s, { key: "2:5", name: "New" })).toBe("New");
    expect(presetShownNameOf({ preset: null } as never, null)).toBe("");
    expect(presetShownNameOf({ preset: { setlist: 0, number: 1, name: "" } } as never, null)).toBe("");
    expect(pendingRowOf(5, ["a", "b", "c", "d", "e", "f"], s, null, { key: "2:5", name: "New" })).toBe(
      "New (not saved)",
    );
    expect(pendingRowOf(4, ["a", "b", "c", "d", "e", "f"], s, null, { key: "2:5", name: "New" })).toBe("e");
    expect(pendingRowOf(5, ["a", "b", "c", "d", "e", "f"], s, 1, { key: "2:5", name: "New" })).toBe("f");
    expect(pendingRowOf(5, ["a", "b", "c", "d", "e", "f"], s, null, null)).toBe("f");
    expect(pendingRowOf(5, [], { preset: null } as never, null, { key: "2:5", name: "New" })).toBe("undefined");
    expect(setlistOfState(s)).toBe(2);
    expect(setlistOfState({ preset: { setlist: 2.5, number: 1 } } as never)).toBeNull();
    expect(setlistOfState({ preset: null } as never)).toBeNull();
    expect(setlistNamesOf(s)).toEqual(["Bank A", "Bank B", "Bank C"]);
    expect(setlistNamesOf({ setlists: {} } as never)).toEqual([]);
    expect(setlistNamesOf({ setlists: { names: "x" } } as never)).toEqual([]);
    expect(loadedPresetsOf(s, { setlist: 2, names: null }, 2)).toEqual([
      "Zero",
      "One",
      "Two",
      "Three",
      "Four",
      "Loaded",
    ]);
    expect(loadedPresetsOf({ presets: [] } as never, { setlist: 2, names: ["L"] }, 2)).toEqual(["L"]);
    expect(loadedPresetsOf({} as never, { setlist: 1, names: ["L"] }, 2)).toBeNull();
    expect(loadedPresetsOf({} as never, { setlist: null, names: ["L"] }, null)).toBeNull();
    expect(lookingAtOf(1, 2)).toBe(1);
    expect(lookingAtOf(2, 2)).toBeNull();
    expect(lookingAtOf(null, 2)).toBeNull();
    expect(shownSetlistOf(1, 2)).toBe(1);
    expect(shownSetlistOf(null, 2)).toBe(2);
  });

  it("reads the names shown for the loaded and the looked-at setlist", () => {
    const { state } = stateWith();
    const s = state as never;
    expect(namesInOf(s, { setlist: 2, names: ["L"] }, 2, 2)).toEqual({
      state: "ok",
      names: ["Zero", "One", "Two", "Three", "Four", "Loaded"],
    });
    expect(namesInOf({} as never, { setlist: null, names: null }, 2, 2)).toEqual({
      state: "reading",
      names: [],
    });
    expect(namesInOf(s, { setlist: null, names: null }, 1, 2)).toEqual({
      state: "ok",
      names: ["Looked A", "Looked B"],
    });
    expect(
      namesInOf({ looking: { setlist: 1, state: "ok", names: "bad" } } as never, { setlist: null, names: null }, 1, 2),
    ).toEqual({ state: "ok", names: [] });
    expect(
      namesInOf({ looking: { setlist: 1, state: "failed" } } as never, { setlist: null, names: null }, 1, 2),
    ).toEqual({ state: "failed", names: [] });
    expect(namesInOf({ looking: { setlist: 1 } } as never, { setlist: null, names: null }, 1, 2)).toEqual({
      state: "reading",
      names: [],
    });
    expect(namesInOf({} as never, { setlist: null, names: null }, 3, 2)).toEqual({
      state: "reading",
      names: [],
    });
  });

  it("answers the unsaved, changed, setlist and pin questions", () => {
    const { state } = stateWith({ undoAt: 4 });
    const s = state as never;
    expect(unsavedOf(s, "2:5", { key: "2:5", at: 4 })).toBe(false);
    expect(unsavedOf(s, "2:5", { key: "2:5", at: 3 })).toBe(true);
    expect(unsavedOf(null as never, "2:5", { key: "2:5", at: 3 })).toBe(false);
    expect(changedHereOf(s, "2:5", { key: "2:5", at: 3 }, null)).toBe(true);
    expect(changedHereOf(s, "2:5", { key: "2:5", at: 4 }, { key: "2:5", name: "New" })).toBe(true);
    expect(changedHereOf(s, "2:5", { key: "2:5", at: 4 }, { key: "2:4", name: "New" })).toBe(false);
    expect(setlistNameOf(s, 1)).toBe("Bank B");
    expect(setlistNameOf(s, 9)).toBe("Setlist 10");
    expect(setlistNameOf(s, null)).toBe("");
    expect(presetListAtOf(s, null)).toBe(5);
    expect(presetListAtOf(s, 1)).toBe(-1);
    expect(presetListAtOf({ preset: null } as never, null)).toBe(-1);
    expect(pinnedInOf(["a", "b", "c"], 2, (number, setlist) => number === 1 && setlist === 2)).toEqual([1]);
    expect(pinnedInOf([], null, () => true)).toEqual([]);
  });
});

describe("preset bar, transport and snapshots", () => {
  it("builds the bar and transport models", () => {
    const { state } = stateWith({ tempo: 120 });
    const s = state as never;
    expect(
      buildPresetBar({
        state: s,
        listed: true,
        number: "005",
        name: "Loaded",
        nameTitle: "Title",
        setlist: "Bank B",
        edited: true,
      }),
    ).toEqual({
      hasPreset: true,
      listed: true,
      number: "005",
      name: "Loaded",
      nameTitle: "Title",
      setlist: "Bank B",
      edited: true,
    });
    expect(
      buildPresetBar({
        state: { preset: null } as never,
        listed: false,
        number: "",
        name: "",
        nameTitle: "",
        setlist: "",
        edited: false,
      }),
    ).toMatchObject({ hasPreset: false });
    expect(buildTransportModel(s, { undo: true, redo: false }, true, false)).toEqual({
      undoDisabled: false,
      redoDisabled: true,
      undoBusy: true,
      redoBusy: false,
      tempo: "120.0",
    });
    expect(buildTransportModel({} as never, {}, false, true)).toEqual({
      undoDisabled: true,
      redoDisabled: true,
      undoBusy: false,
      redoBusy: true,
      tempo: null,
    });
    expect(isBlank("New Preset")).toBe(true);
    expect(isBlank("new preset ")).toBe(true);
    expect(isBlank("Lead")).toBe(false);
    expect(isBlank(null)).toBe(false);
    expect(number3(5)).toBe("005");
    expect(number3(0)).toBe("000");
    expect(number3(undefined)).toBe("undefined");
  });

  it("builds snapshot groups with names and labels", () => {
    const { state } = stateWith();
    const s = state as never;
    const first = buildSnapshotsModel(s, null, (index, saved) => (saved ? "Saved " + saved : ""));
    expect(first).toMatchObject({
      hidden: false,
      group: 0,
      more: true,
      otherLabel: "5–8",
      otherTitle: "Show snapshots 5 to 8",
    });
    const items = first.items as Array<Record<string, unknown>>;
    expect(items).toEqual([
      { index: 0, name: "Saved One", on: false, colour: null },
      { index: 1, name: "Snapshot 2", on: true, colour: null },
      { index: 2, name: "Saved Three", on: false, colour: null },
      { index: 3, name: "Saved Four", on: false, colour: null },
    ]);
    const second = buildSnapshotsModel(
      { ...(s as unknown as Record<string, unknown>), snapshot: 5 } as never,
      null,
      (_index, saved) => saved,
    );
    expect(second).toMatchObject({
      group: 1,
      otherLabel: "1–4",
      otherTitle: "Show snapshots 1 to 4",
    });
    expect(second.items as Array<Record<string, unknown>>).toEqual([
      { index: 4, name: "Five", on: false, colour: null },
      { index: 5, name: "Snapshot 6", on: true, colour: null },
      { index: 6, name: "Seven", on: false, colour: null },
      { index: 7, name: "Eight", on: false, colour: null },
    ]);
    expect(buildSnapshotsModel(s, 1, (_i, saved) => saved).group).toBe(1);
    expect(buildSnapshotsModel({ snapshots: ["A", "B"] } as never, null, (_i, saved) => saved)).toMatchObject({
      hidden: false,
      group: 0,
      more: false,
      otherLabel: "5–2",
      otherTitle: "Show snapshots 5 to 2",
    });
    expect(buildSnapshotsModel({ snapshots: [] } as never, null, () => "")).toEqual({
      hidden: true,
      group: 0,
      items: [],
      more: false,
      otherLabel: "5–0",
      otherTitle: "Show snapshots 5 to 0",
    });
    expect(buildSnapshotsModel({} as never, null, () => "").hidden).toBe(true);
  });
});

describe("preset list, drawer and grid models", () => {
  it("builds the preset list rows, tabs and read state", () => {
    const input = listInput();
    const built = buildPresetList(input);
    expect(built.key).toEqual(expect.any(String));
    expect(built.list).toMatchObject({
      left: 120,
      two: true,
      shownName: "Set 2",
      shownIndex: 2,
      readState: "ok",
      wait: null,
    });
    const pinnedRows = built.list.pinnedRows as Array<Record<string, unknown>>;
    expect(pinnedRows.map((row) => row.index)).toEqual([0, 3]);
    expect(pinnedRows[0]).toMatchObject({ pinned: true, current: false, number: "000", name: "Zero", title: "Pinned" });
    const rows = built.list.rows as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(6);
    expect(rows[5]).toMatchObject({ index: 5, current: true, number: "005", name: "Loaded", title: "" });
    const setlists = built.list.setlists as Array<Record<string, unknown>>;
    expect(setlists).toEqual([
      { index: 0, name: "Bank A", shown: false, loaded: false, count: "2" },
      { index: 1, name: "Bank B", shown: false, loaded: false, count: "" },
      { index: 2, name: "Bank C", shown: true, loaded: true, count: null },
    ]);
    const changedSeen = buildPresetList({ ...input, seenNames: { ...input.seenNames, 2: ["X", "Y"] } });
    expect(changedSeen.key).not.toBe(built.key);
    const noLists = buildPresetList({ ...input, lists: [], seenNames: {} });
    expect(noLists.list).toMatchObject({ two: false, setlists: [] });
    expect(buildPresetList({ ...input, read: { state: "failed", names: [] } }).list).toMatchObject({
      readState: "failed",
      wait: { failed: true },
    });
    expect(buildPresetList({ ...input, read: { state: "reading", names: [] } }).list.wait).toEqual({ failed: false });
    const pending = buildPresetList({
      ...input,
      pendingRow: (index, names) => (index === 5 ? "Pending (not saved)" : String(names[index])),
    });
    expect((pending.list.rows as Array<Record<string, unknown>>)[5]?.name).toBe("Pending (not saved)");
  });

  it("builds the preset drawer with search, pins, strip and empty words", () => {
    const { state } = stateWith();
    const input: PresetDrawerInput = {
      ...listInput(),
      query: "",
      queryText: "",
      pins: ["2:5"],
      preset: state.preset,
      lookingAt: 1,
      isPinned: (number, setlist) => number === 0 && setlist === 2,
      canExpandPresets: () => true,
      expandIcon: () => "<svg/>",
    };
    const built = buildPresetDrawer(input);
    expect(built.key).toEqual(expect.any(String));
    expect(built.data).toMatchObject({
      headerSide: "",
      canExpand: true,
      expandIcon: "<svg/>",
      shownSetlist: 2,
      shownName: "Set 2",
      setlistExists: true,
      query: "",
      readState: "ok",
      wait: false,
      emptyText: "",
      center: true,
    });
    const setlists = built.data.setlists as Array<Record<string, unknown>>;
    expect(setlists[2]).toEqual({ index: 2, label: "Bank C  • loaded" });
    expect(built.data.strip).toEqual({
      lookedAtName: "Set 1",
      loadedName: "005 Loaded",
      loadedSetlistName: "Set 2",
      backLabel: "Back to Set 2",
      backIndex: 2,
    });
    const rows = built.data.rows as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(6);
    expect(rows[0]).toMatchObject({
      index: 0,
      number: "000",
      name: "Zero",
      current: false,
      blank: false,
      pinned: true,
      title: "000 Zero (pinned)",
    });
    expect((built.data.pinnedRows as Array<Record<string, unknown>>).map((row) => row.index)).toEqual([0, 3]);

    const searched = buildPresetDrawer({ ...input, query: "load", queryText: "Load" });
    expect((searched.data.rows as Array<Record<string, unknown>>).map((row) => row.index)).toEqual([5]);
    expect((searched.data.pinnedRows as Array<Record<string, unknown>>).length).toBe(0);
    const byNumber = buildPresetDrawer({ ...input, query: "003", queryText: "003" });
    expect((byNumber.data.rows as Array<Record<string, unknown>>).map((row) => row.index)).toEqual([3]);
    const noMatch = buildPresetDrawer({ ...input, query: "zzz", queryText: "zzz" });
    expect((noMatch.data.rows as Array<Record<string, unknown>>).length).toBe(0);
    expect(noMatch.data.emptyText).toBe("No preset matches.");
    const waiting = buildPresetDrawer({ ...input, names: [], top: [], query: "", read: { state: "ok", names: [] } });
    expect(waiting.data.emptyText).toBe("Waiting for the setlist from HX Edit.");
    const failed = buildPresetDrawer({ ...input, read: { state: "failed", names: [] }, query: "zzz" });
    expect(failed.data).toMatchObject({ wait: true, emptyText: "" });
    const noPreset = buildPresetDrawer({ ...input, preset: null, lookingAt: null });
    expect(noPreset.data.strip).toBeNull();
    const noLists = buildPresetDrawer({
      ...input,
      lists: [],
      preset: { setlist: 2, number: 5, name: "Loaded" },
    });
    expect(noLists.data).toMatchObject({ headerSide: "Set 2", setlistExists: false });
    const blank = buildPresetDrawer({
      ...input,
      names: ["New Preset"],
      top: [],
      read: { state: "ok", names: ["New Preset"] },
    });
    expect((blank.data.rows as Array<Record<string, unknown>>)[0]?.blank).toBe(true);
    const noSetlist = buildPresetDrawer({
      ...input,
      lists: [],
      preset: { setlist: undefined, number: 5, name: "Loaded" },
    });
    expect(noSetlist.data.headerSide).toBe("");
  });

  it("builds the preset grid cards, banks, tabs, strip and loaded preset", () => {
    const { facts, state } = stateWith();
    const deps = { blockFacts: facts } as unknown as PresetNavigationDeps;
    const names = ["Zero", "One", "Two", "Three", "Four", "New Preset", "Six", "Seven", "Eight", "Nine"];
    const input: PresetGridInput = {
      state,
      lists: ["Bank A", "Bank B"],
      shown: 1,
      read: { state: "ok", names },
      setlist: 2,
      at: 5,
      rows: [
        { dsp: 0, blocks: [ampBlock] },
        { dsp: 1, blocks: [delayBlock] },
      ],
      now: ampBlock,
      pins: ["0:5"],
      gridQuery: "",
      gridQueryText: "",
      hideBlank: false,
      unsaved: true,
      dsp: { 0: { used: 15, budget: 60 }, 1: { used: 75, budget: 75 } },
      isPinned: (number, setlist) => number === 5 && setlist === 1,
      setlistName: (index) => (index === null || index === undefined ? "" : "Set " + index),
      lookingAt: 0,
      pendingRow: (index, list) => String(list[index]),
      presetShownName: () => "Shown",
      pendingHere: () => true,
      changedHere: () => true,
      toneTarget: () => delayBlock,
    };
    const built = buildPresetGrid(deps, input);
    expect(built.used).toBe(9);
    expect(built.namesLength).toBe(10);
    expect(built.key).toEqual(expect.any(String));
    expect(built.grid).toMatchObject({
      listsPresent: true,
      tabsHidden: false,
      setname: "",
      setnameHidden: true,
      mainClass: "main t s",
      query: "",
      hideBlank: false,
      countText: "9 of 10 in use",
      strip: {
        lookedAtName: "Set 0",
        loadedName: "005 Loaded",
        loadedSetlistName: "Set 2",
        backLabel: "Back to Set 2",
        backIndex: 2,
      },
    });
    const tabs = built.grid.tabs as Array<Record<string, unknown>>;
    expect(tabs).toEqual([
      { index: 0, label: "Bank A", on: false, loaded: false, title: "Show Bank A’s presets (nothing is loaded)" },
      { index: 1, label: "Bank B", on: true, loaded: false, title: "Show Bank B’s presets (nothing is loaded)" },
    ]);
    const banks = built.grid.banks as Array<Array<Record<string, unknown>>>;
    expect(banks[0]?.map((card) => card.number)).toEqual([0, 1, 2, 3, 8, 9]);
    expect(banks[1]?.map((card) => card.number)).toEqual([4, 5, 6, 7]);
    expect(banks[0]?.[0]).toMatchObject({
      number: 0,
      number3: "000",
      name: "Zero",
      blank: false,
      on: false,
      hit: false,
      dim: false,
      pinned: false,
      title: "000 Zero: click to load it",
      pinTitle: "Pin it (it then sits at the top of the preset lists)",
    });
    expect(banks[1]?.[1]).toMatchObject({
      number: 5,
      name: "New Preset",
      blank: true,
      on: true,
      pinned: true,
      title: "005 New Preset (loaded)",
      pinTitle: "Pinned: click to unpin",
    });
    const preset = built.grid.preset as Record<string, unknown>;
    expect(preset).toMatchObject({
      number: "005",
      setlistName: "Set 2",
      name: "Shown (not saved)",
      changed: true,
      pinned: false,
      pinIcon: expect.any(String),
    });
    const paths = preset.paths as Array<Record<string, unknown>>;
    expect(paths).toHaveLength(2);
    const blocks = paths[0]?.blocks as Array<Record<string, unknown>>;
    expect(blocks[0]).toMatchObject({
      dsp: 0,
      id: "block1",
      title: "US Double Nrm",
      tint: [11, 22, 33],
      images: ["/assets/amp.png"],
      off: false,
      on: true,
      target: false,
    });
    expect(blocks[0]?.title).toBe("US Double Nrm");
    const delay = (paths[1]?.blocks as Array<Record<string, unknown>>)[0];
    expect(delay).toMatchObject({ off: true, on: false, target: true });
    expect(preset.meters).toEqual([
      { share: 25, width: 25 },
      { share: 100, width: 100 },
    ]);
    expect(preset.snapshots).toEqual([
      { index: 0, name: "One", on: false },
      { index: 1, name: "Snapshot 2", on: true },
      { index: 2, name: "Three", on: false },
      { index: 3, name: "Four", on: false },
      { index: 4, name: "Five", on: false },
      { index: 5, name: "Snapshot 6", on: false },
      { index: 6, name: "Seven", on: false },
      { index: 7, name: "Eight", on: false },
    ]);

    const filtered = buildPresetGrid(deps, {
      ...input,
      lists: [],
      gridQuery: "si",
      gridQueryText: "six",
      hideBlank: true,
      read: { state: "ok", names: ["New Preset", "Six"] },
      at: 1,
      lookingAt: null,
      pendingHere: () => false,
      changedHere: () => false,
    });
    const filteredBanks = filtered.grid.banks as Array<Array<Record<string, unknown>>>;
    expect(filteredBanks.flat().map((card) => card.number)).toEqual([1]);
    expect(filteredBanks.flat()[0]).toMatchObject({ name: "Six", hit: true, dim: false });
    expect(filtered.grid).toMatchObject({
      hideBlank: true,
      query: "six",
      countText: "1 of 2 in use",
      strip: null,
      setname: "Set 2",
      setnameHidden: false,
      mainClass: "main",
    });
    expect((filtered.grid.preset as Record<string, unknown>).name).toBe("Shown");

    const readCases: Array<{ read: { state: string; names: unknown[] }; expected: string }> = [
      { read: { state: "reading", names: [] }, expected: "Reading Set 1 from the Floor…" },
      { read: { state: "failed", names: [] }, expected: "HX Edit did not give Set 1’s presets" },
      { read: { state: "ok", names: [] }, expected: "Waiting for the setlist from HX Edit" },
    ];
    for (const { read, expected } of readCases) {
      expect(buildPresetGrid(deps, { ...input, read, lists: [] }).grid).toMatchObject({
        countText: expected,
        tabsHidden: true,
      });
    }
    const noPreset = stateWith({ preset: null });
    const withoutPreset = buildPresetGrid({ blockFacts: noPreset.facts } as unknown as PresetNavigationDeps, {
      ...input,
      state: noPreset.state,
      lists: [],
      dsp: null as never,
      now: null,
    });
    expect(withoutPreset.grid.preset).toBeUndefined();
    expect(withoutPreset.grid).toMatchObject({ tabs: [], mainClass: "main", strip: null });
    const blankAt = buildPresetGrid(deps, {
      ...input,
      at: 0,
      hideBlank: true,
      read: { state: "ok", names: ["New Preset"] },
    });
    expect((blankAt.grid.banks as Array<Array<Record<string, unknown>>>)[0]).toHaveLength(1);
  });
});

void (null as unknown as Block);
