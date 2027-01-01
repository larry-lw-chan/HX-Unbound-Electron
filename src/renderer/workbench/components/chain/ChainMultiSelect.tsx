// The chain view's multi-select bar: tick blocks to pick several, then run one batch action
// (bypass or remove) through the `several` ask, or clear the selection.

import { useState } from "react";

import type { BoardModel } from "../../board-models";
import type { ChainBlockChoice } from "../../services/ChainMultiSelect";
import { chainBatchActions, chainBlockChoices, severalBlocks, toggleChainBlock } from "../../services/ChainMultiSelect";

export interface ChainMultiSelectProps {
  model: BoardModel | null;
  ask: (name: string, value?: unknown) => void;
}

/** One block's checkbox in the multi-select list. */
function ChainBlockTick({
  choice,
  checked,
  onToggle,
}: {
  choice: ChainBlockChoice;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <label>
      <input type="checkbox" checked={checked} onChange={onToggle} />
      {choice.name}
    </label>
  );
}

/** Renders the tick list of chain blocks and the batch action buttons of the selection. */
export default function ChainMultiSelect({ model, ask }: ChainMultiSelectProps) {
  const [selected, setSelected] = useState<string[]>([]);
  const choices = chainBlockChoices(model);
  const chosen = selected.filter((key) => choices.some((choice) => choice.key === key));
  const batch = chainBatchActions(chosen);
  const run = (what: "bypass" | "remove"): void => {
    const blocks = severalBlocks(choices, chosen);
    if (blocks.length === 0) return;
    ask("several", { what, blocks });
    if (what === "remove") setSelected([]);
  };
  return (
    <div className="chain-multi" role="group" aria-label="Select several blocks">
      <span>Select several:</span>
      {choices.map((choice) => (
        <ChainBlockTick
          key={choice.key}
          choice={choice}
          checked={chosen.includes(choice.key)}
          onToggle={() => setSelected(toggleChainBlock(chosen, choice.key))}
        />
      ))}
      {batch.map((action) => (
        <button key={action.what} className="btn sm" onClick={() => run(action.what)}>
          {action.label}
        </button>
      ))}
      {chosen.length ? (
        <button className="btn sm" onClick={() => setSelected([])}>
          Clear
        </button>
      ) : null}
    </div>
  );
}
