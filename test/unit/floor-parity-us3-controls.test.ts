import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { BoardModel, BoardTile } from "../../src/renderer/workbench/board-models";
import type { PresetEnds } from "../../src/shared/types/floorAux";
import {
  chainBatchActions,
  chainBlockChoices,
  severalBlocks,
  toggleChainBlock,
} from "../../src/renderer/workbench/services/ChainMultiSelect";
import { buildSnapshotsModel } from "../../src/renderer/workbench/services/PresetNavigationViews";
import ChainMultiSelect from "../../src/renderer/workbench/components/chain/ChainMultiSelect";
import TempoEndsPanel from "../../src/renderer/workbench/components/inspector/TempoEndsPanel";

function tile(id: string, name: string, enabled = true): BoardTile {
  return { block: { dsp: 0, id }, name, enabled } as unknown as BoardTile;
}

function board(): BoardModel {
  const a = [tile("block0", "Amp"), tile("block1", "Cab", false)];
  return {
    paths: [{ dsp: 0, a, b: null }],
    layout: "classic",
  } as unknown as BoardModel;
}

const ENDS: PresetEnds = {
  inputZ: 3,
  inputPad: 0,
  powercab: 1,
  dt: 2,
  powercabMode: null,
  powercabVoicing: null,
  variax: {},
  powercabPart: null,
  dtPart: null,
  gates: { variax: null, powercab: null, dt: null },
};

describe("snapshot colour in the snapshot model", () => {
  it("carries each snapshot's Floor colour (0 automatic, 1..11) into the snapshot bar model", () => {
    const model = buildSnapshotsModel(
      { snapshots: ["Clean", "Lead"], snapshot: 1, snapshotColours: [0, 4] } as never,
      null,
      (_i, saved) => saved,
    );
    expect(model.items).toEqual([
      { index: 0, name: "Clean", on: false, colour: 0 },
      { index: 1, name: "Lead", on: true, colour: 4 },
    ]);
    const none = buildSnapshotsModel({ snapshots: ["Clean"], snapshot: 0 } as never, null, (_i, saved) => saved);
    expect(none.items).toEqual([{ index: 0, name: "Clean", on: true, colour: null }]);
  });
});

describe("chain multi-select", () => {
  it("lists the board's blocks once and toggles the ticked keys", () => {
    const choices = chainBlockChoices(board());
    expect(choices.map((choice) => [choice.key, choice.name, choice.enabled])).toEqual([
      ["0|block0", "Amp", true],
      ["0|block1", "Cab", false],
    ]);
    expect(toggleChainBlock([], choices[0]!.key)).toEqual(["0|block0"]);
    expect(toggleChainBlock(["0|block0"], "0|block0")).toEqual([]);
  });

  it("makes the several ask references and the batch buttons of the selection", () => {
    const choices = chainBlockChoices(board());
    expect(severalBlocks(choices, ["0|block0"])).toEqual([{ dsp: 0, id: "block0" }]);
    expect(chainBatchActions(["0|block0", "0|block1"])).toEqual([
      { what: "bypass", label: "Bypass 2 selected" },
      { what: "remove", label: "Remove 2 selected" },
    ]);
    expect(chainBatchActions([])).toEqual([]);
  });

  it("renders a tick box for each block and asks several with the ticked blocks", () => {
    const markup = renderToStaticMarkup(createElement(ChainMultiSelect, { model: board(), ask: () => undefined }));
    expect(markup).toContain('aria-label="Select several blocks"');
    expect(markup).toContain('type="checkbox"');
    expect(markup).toContain("Amp");
    expect(markup).toContain("Cab");
  });
});

describe("tempo destination and preset ends panel", () => {
  it("shows the tempo destination choices and reads/sets through the tempoDestination and ends asks", () => {
    const markup = renderToStaticMarkup(
      createElement(TempoEndsPanel, { ask: () => undefined, ends: ENDS, tempoDestination: "preset" }),
    );
    expect(markup).toContain("Tempo destination");
    expect(markup).toContain("Each snapshot");
    expect(markup).toContain("This preset");
    expect(markup).toContain("Global");
    expect(markup).toContain("Input impedance");
    expect(markup).toContain("Input pad");
    expect(markup).toContain("Powercab");
    expect(markup).toContain("DT");
    expect(markup).toContain('value="3"');
    expect(markup).toContain("one undo step");
    expect(markup).toContain("Read the preset’s ends");
  });
});
