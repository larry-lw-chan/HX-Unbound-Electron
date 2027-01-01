// Multi-block selection in the chain view: the blocks the board shows, the keys the player ticks
// for a batch action, and the `several` requests the batch buttons send (bypass or remove).

import type { BoardModel } from "../board-models";

export interface ChainBlockChoice {
  key: string;
  dsp: number;
  id: string;
  name: string;
  enabled: boolean;
}

/** The chain blocks the board shows, in path order, each one once. */
export function chainBlockChoices(board: BoardModel | null | undefined): ChainBlockChoice[] {
  const tiles = (board?.paths ?? []).flatMap((path) => [...(path.a ?? []), ...(path.b ?? [])]);
  const choices: ChainBlockChoice[] = [];
  for (const tile of tiles) {
    if (!tile?.block) continue;
    const block = tile.block;
    const key = `${block.dsp}|${block.id}`;
    if (choices.some((choice) => choice.key === key)) continue;
    choices.push({ key, dsp: block.dsp, id: block.id, name: tile.name || block.id, enabled: tile.enabled !== false });
  }
  return choices;
}

/** Toggles one chain block in the multi-selection. */
export function toggleChainBlock(selected: readonly string[], key: string): string[] {
  return selected.includes(key) ? selected.filter((item) => item !== key) : [...selected, key];
}

/** The block references of the ticked chain blocks, for the `several` ask. */
export function severalBlocks(
  choices: readonly ChainBlockChoice[],
  selected: readonly string[],
): Array<{ dsp: number; id: string }> {
  return choices.filter((choice) => selected.includes(choice.key)).map(({ dsp, id }) => ({ dsp, id }));
}

/** The batch action buttons a selection offers: bypass every ticked block, or remove them. */
export function chainBatchActions(selected: readonly string[]): Array<{ what: "bypass" | "remove"; label: string }> {
  if (selected.length === 0) return [];
  const n = selected.length;
  return [
    { what: "bypass", label: `Bypass ${n} selected` },
    { what: "remove", label: `Remove ${n} selected` },
  ];
}
