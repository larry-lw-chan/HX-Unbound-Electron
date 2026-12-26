export default function BypassTab({block, onBypass}) {
  if (!block) return null;
  return (
    <div className="tab-body">
      <button className="btn" onClick={() => onBypass && onBypass(block, !block.enabled)}>
        {block.enabled ? 'Bypass block' : 'Turn block on'}
      </button>
    </div>
  );
}
