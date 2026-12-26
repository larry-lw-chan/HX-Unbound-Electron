import { useWorkbench } from '../../WorkbenchContext.jsx';

export default function LibraryView() {
  const {library, state, ask} = useWorkbench();
  if (!library) return <div className="waiting">Reading the library…</div>;
  const rows = library.rows || [];
  return (
    <div className="library-view">
      <p>{rows.length} captures in the NAM library</p>
      {rows.map(row => (
        <button key={row.id || row.identity} className="row"
          onClick={() => ask('library', {do: 'use', id: row.id || row.identity})}>
          <span>{row.name}</span><small>{row.kind || row.gear || ''}</small>
        </button>
      ))}
      {state ? <p className="lead">{(state.captures || []).length} captures on the Floor</p> : null}
    </div>
  );
}
