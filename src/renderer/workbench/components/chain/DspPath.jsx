import BlockTile from './BlockTile.jsx';
import SplitJoinNode from './SplitJoinNode.jsx';

export default function DspPath({dsp, blocks = [], selected, onSelect, nameOf, tintOf}) {
  return (
    <section className="dsp-path" data-dsp={dsp}>
      {blocks.map(block => block.id === 'split' || block.id === 'join' ? (
        <SplitJoinNode key={block.id} block={block} selected={selected === block.id}
          label={block.id === 'split' ? 'Split' : 'Mixer'} />
      ) : (
        <BlockTile key={block.id} block={block} name={nameOf ? nameOf(block) : block.model}
          tint={tintOf ? tintOf(block) : []} selected={selected === block.id}
          onClick={() => onSelect && onSelect(block)} />
      ))}
    </section>
  );
}
