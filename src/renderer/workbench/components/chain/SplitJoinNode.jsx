export default function SplitJoinNode({block, label, selected}) {
  return <div className={'blk' + (selected ? ' sel' : '')} title={label}><span className="nm">{label}</span></div>;
}
