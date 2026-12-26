import BlockCard from './BlockCard.jsx';
import BlockControls from './BlockControls.jsx';
import BypassTab from './BypassTab.jsx';
import SnapshotTab from './SnapshotTab.jsx';
import EndpointPicker from './EndpointPicker.jsx';
import ClassicEditArea from './ClassicEditArea.jsx';
import ModelCapturePicker, {BlockPicture} from '../picker/ModelCapturePicker.jsx';
import { useOptionalWorkbench } from '../../WorkbenchContext.jsx';

const TABS = [['controls', 'Controls'], ['bypass', 'Bypass and controllers'], ['snaps', 'Snapshot values']];

function Tabs({active, actions}) {
  return (
    <div className="tabs">
      {TABS.map(([name, label]) => (
        <button key={name} className={active === name ? 'on' : ''} onClick={() => actions.inspectorTab && actions.inspectorTab(name)}>{label}</button>
      ))}
    </div>
  );
}

function CapturePanel({view, state, actions}) {
  const taken = view.taken;
  if (!taken) return null;
  return (
    <aside className="capt">
      <h5>Capture on this block <span className="num">IR slot {taken.slot}</span></h5>
      <div className="who">
        <img className="pic" alt="" src={taken.urls[0]} />
        <div><b>{taken.name}</b><small>{taken.kind}</small></div>
      </div>
      <dl className="kv">
        <dt>Engine</dt><dd>{view.engine}</dd>
        <dt>This block</dt>
        <dd className="num">{view.costShare !== null ? view.costShare + '% of DSP ' + (view.block.dsp + 1) + (view.isNam ? ' (the same for every capture)' : ' (measured)') : 'Not measured yet (remove it, then Undo)'}</dd>
        {view.dspShare !== null ? <><dt>DSP {view.block.dsp + 1} in all</dt><dd className="num">{view.dspShare}% in use</dd></> : null}
      </dl>
      <div className="btnrow"><button className="btn pri" onClick={() => actions.inspectorOpenPicker && actions.inspectorOpenPicker('captures')}>⇄ Change capture</button></div>
      <p className="later">The capture's light version, its level and A/B compare are in the NAM library for now.{' '}
        <button onClick={() => actions.setView && actions.setView('open', 'library')} title="Opens the NAM library over the whole work area">Open the NAM library</button></p>
    </aside>
  );
}

function classFor(data) {
  if (data.mode === 'empty') return 'insp';
  if (data.mode === 'adding') return 'insp adding';
  if (data.mode === 'endpoint') return 'insp pick endpoint';
  if (data.mode === 'picker') return 'insp pick';
  if (data.mode === 'edit') return 'insp edit' + (data.block && !data.block.isPlace && !data.block.enabled ? ' off' : '');
  return 'insp' + (data.view && data.view.isNam ? ' nam' : '') + (data.view && !data.view.enabled ? ' off' : '')
    + (data.panelTab === 'controls' ? '' : ' tabbed') + (data.coming ? ' coming' : '');
}

function contentFor(data, act, ask) {
  const {mode, state, catalog, view} = data;
  if (mode === 'endpoint') return <EndpointPicker endpoint={data.endpoint} actions={act} />;
  if (mode === 'picker') return <ModelCapturePicker picker={data.picker} actions={act} />;
  if (mode === 'edit') return <ClassicEditArea data={data} actions={act} ask={ask} />;
  if (mode === 'adding') {
    const adding = data.adding || {};
    return (
      <div className="card">
        {adding.pics && adding.pics.length ? <BlockPicture view={{pictures: adding.pics}} /> : <div className="pic place">+</div>}
        <div><h4>Adding {adding.name || 'the block'}…</h4><p style={{color: 'var(--dim)'}}>Path {(adding.dsp || 0) + 1} · lane {adding.lane ? 'B' : 'A'} · place {(adding.place || 0) + 1}</p></div>
        <span className="hint">It is picked here as soon as HX Edit has it. Undo takes it away again.</span>
      </div>
    );
  }
  if (mode === 'empty' || !view) {
    return <div className="empty" style={{gridColumn: '1 / -1'}}><span><b>{state && state.blocks.length ? 'Pick a block' : 'Workbench'}</b>{state && state.blocks.length ? 'Click a block in the chain above, or select one on the Floor.' : 'Waiting for a preset from HX Edit.'}</span></div>;
  }
  const block = view.block;
  const model = (catalog.models || {})[block.model] || {params: []};
  const list = (model.params || []).filter(param => !(view.isNam && param.id === 'Index'));
  return (
    <>
      <BlockCard view={view} actions={act} ask={ask} />
      <div className="ctl">
        <Tabs active={data.panelTab} actions={act} />
        {data.panelTab === 'controls'
          ? <BlockControls params={list} block={block} catalog={catalog} state={state} ask={ask} />
          : data.panelTab === 'bypass'
            ? <BypassTab block={block} params={list} catalog={catalog} state={state} ask={ask} />
            : <SnapshotTab block={block} params={list} catalog={catalog} state={state} ask={ask} />}
      </div>
      {view.isNam && view.taken ? <CapturePanel view={view} state={state} actions={act} /> : null}
    </>
  );
}

export default function WorkbenchInspector({data, actions, ask} = {}) {
  const context = useOptionalWorkbench();
  const model = data || (context && context.ui.inspector);
  const act = actions || (context && context.actions) || {};
  const send = ask || (context && context.ask);
  if (!model) return <section className="insp" id="insp" aria-label="The selected block" />;
  const style = model.view ? {'--c': model.view.tint.join(' ')}
    : model.mode === 'endpoint' ? {'--c': '152 152 152'} : undefined;
  return (
    <section className={classFor(model)} id="insp" aria-label="The selected block" style={style}>
      {contentFor(model, act, send)}
    </section>
  );
}
