import { useWorkbench } from '../../WorkbenchContext.jsx';

function RailButton({item, onSelect}) {
  return (
    <button className={item.cls || undefined} title={item.title} aria-pressed={!!item.on}
      onClick={() => onSelect(item.name)}>
      <span style={{display: 'contents'}} dangerouslySetInnerHTML={{__html: item.icon || ''}} />
      {item.words}
    </button>
  );
}

// The side rail and, in Classic+, its Tools box. The view models are produced by the runtime's
// rail logic (workbenchRailOn); selection is sent back through the runtime actions ref.
export default function Rail() {
  const {ui, actions} = useWorkbench();
  const data = ui.rail || {ariaLabel: 'Library', hidden: true, items: [], tools: [], toolboxImplicit: true};
  const select = name => actions.current && actions.current.setView
    ? actions.current.setView('rail', name)
    : undefined;
  const renderItem = (item, index) => item.sep
    ? <div key={'sep' + index} className="sep" />
    : <RailButton key={item.name || index} item={item} onSelect={select} />;
  return (
    <>
      <nav className="rail" id="rail" aria-label={data.ariaLabel || 'Library'}>
        {(data.items || data.rail || []).map(renderItem)}
      </nav>
      <div className="toolbox" id="toolbox" aria-label="Tools" hidden={data.hidden !== false}>
        {data.tools ? <h3>Tools</h3> : null}
        {(data.tools || []).map(renderItem)}
      </div>
    </>
  );
}
