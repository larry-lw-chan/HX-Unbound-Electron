export default function BlockTile({block, name, tint, selected, onClick, children}) {
  const className = 'blk' + (selected ? ' sel' : '') + (block.enabled ? '' : ' off')
    + (block.path === 1 && /^block/.test(block.id) ? ' low' : '');
  return (
    <button className={className} style={{'--c': (tint || []).join(' ')}} onClick={onClick}
      title={name + (block.enabled ? '' : ' (bypassed)')}>
      {children || <span className="nm">{name}</span>}
    </button>
  );
}
