export default function SnapshotTab({names = [], snapshot, onChange}) {
  return (
    <div className="tab-body snaps">
      {names.map((name, index) => (
        <button key={index} className={index === snapshot ? 'on' : ''}
          onClick={() => onChange && onChange(index)}>{name || 'Snapshot ' + (index + 1)}</button>
      ))}
    </div>
  );
}
