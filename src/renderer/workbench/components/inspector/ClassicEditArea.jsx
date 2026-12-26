import BlockCard from './BlockCard.jsx';
import BlockControls from './BlockControls.jsx';
import BypassTab from './BypassTab.jsx';
import SnapshotTab from './SnapshotTab.jsx';
import {BlockPicture, PickerCategories, PickerHead, PickerRows, POWER, TRASH} from '../picker/ModelCapturePicker.jsx';

const TABS = [['controls', 'Edit'], ['bypass', 'Bypass and controllers'], ['snaps', 'Snapshot values']];

function Tabs({active, actions, disabled}) {
  return (
    <div className="tabs">
      {TABS.map(([name, label]) => (
        <button key={name} className={active === name || (disabled && name === 'controls') ? 'on' : ''}
          disabled={disabled && name !== 'controls'}
          onClick={() => { if (!disabled || name === 'controls') actions.inspectorTab(name); }}>{label}</button>
      ))}
    </div>
  );
}

function SwapLine({picker, actions, view}) {
  if (picker.lined) {
    const choice = picker.lined;
    return (
      <div className="swapline">
        <img className="swappic" alt="" src={(choice.pics || [])[0]} />
        <div><small>Replace with</small><b>{choice.name}</b>
          <span>{choice.full ? 'Not enough room on DSP ' + (view.block.dsp + 1) : (choice.share ? choice.share + ' of DSP ' : 'DSP ') + (view.block.dsp + 1)}</span></div>
        <button className="btn pri swapgo" disabled={choice.full}
          title={choice.full ? 'It does not fit: ' + choice.why : 'Replace ' + view.name + ' (Enter)'}
          onClick={() => actions.inspectorPick(choice.item, 'double')}>Replace</button>
      </div>
    );
  }
  if (picker.replaced) return <div className="swapline swapdone"><b>Replaced {picker.replaced.was}.</b><span>Undo in the top bar puts it back.</span></div>;
  return null;
}

function ParamsBox({view, picker, data, actions, ask, list}) {
  const {state, catalog} = data;
  const block = view.block;
  if (block.isPlace) {
    return (
      <div className="ebox params">
        <h3><em><span>New block</span><small>Path {block.dsp + 1} · lane {block.lane ? 'B' : 'A'} · place {block.place + 1}</small></em>
          <span className="acts2"><button className="btn" onClick={() => actions.inspectorClose()}>Cancel</button></span></h3>
        <div /><div className="sliders"><p className="note2">Click a model or a capture in the lists to add it here. Undo takes it away again.</p></div>
      </div>
    );
  }
  return (
    <div className="ebox params">
      <h3>
        <em>
          {view.isChain ? <BlockPicture view={view} className="pic" /> : null}
          <span>{view.name}</span><small>{view.status}</small>
        </em>
        <span className="acts2">
          {view.isChain && view.bypass ? (
            <button className="btn power" aria-pressed={view.enabled} title={view.enabled ? 'On: click to bypass' : 'Bypassed: click to turn on'}
              onClick={() => ask('set', {dsp: block.dsp, id: block.id, key: '@enabled', value: !view.enabled, phase: 'single'})}
              dangerouslySetInnerHTML={{__html: POWER}} />
          ) : null}
          {view.isChain ? (
            <button className="btn danger" title="Remove this block (Delete). Undo puts it back." aria-label="Remove this block"
              onClick={() => actions.inspectorRemove(block)} dangerouslySetInnerHTML={{__html: TRASH}} />
          ) : null}
        </span>
      </h3>
      <div><SwapLine picker={picker} actions={actions} view={view} />
        {view.taken ? (
          <div className="capline" title={view.taken.name}>
            Capture <b>{view.taken.name}</b>
            <span>{view.taken.kind} · IR slot {block.slot}{view.costShare !== null ? ' · this block ' + view.costShare + '% of DSP ' + (block.dsp + 1) : ''}</span>
            <span className="sp" /><button onClick={() => actions.setView('open', 'library')} title="Its light version, its level and A/B compare: the NAM library">NAM library</button>
          </div>
        ) : null}
      </div>
      <BlockControls params={list} block={block} catalog={catalog} state={state} ask={ask} slider />
    </div>
  );
}

export default function ClassicEditArea({data, actions, ask}) {
  const {block, view, picker} = data;
  const {state, catalog} = data;
  if (!block) {
    return (
      <>
        <Tabs active="controls" actions={actions} disabled />
        <div className="empty"><span><b>{state.blocks.length ? 'Pick a block' : 'Classic+'}</b>{state.blocks.length ? 'Click a block in the signal flow above, or select one on the Floor.' : 'Waiting for a preset from HX Edit.'}</span></div>
      </>
    );
  }
  const model = view ? ((catalog.models || {})[block.model] || {params: []}) : {params: []};
  const list = (model.params || []).filter(param => !(view && view.isNam && param.id === 'Index'));
  if (data.panelTab === 'bypass') {
    return <><Tabs active="bypass" actions={actions} /><BypassTab block={block} params={list} catalog={catalog} state={state} ask={ask} /></>;
  }
  if (data.panelTab === 'snaps') {
    return <><Tabs active="snaps" actions={actions} /><SnapshotTab block={block} params={list} catalog={catalog} state={state} ask={ask} /></>;
  }
  const chain = block.isPlace || (view && (view.isChain || view.isEnd || view.isSplit || view.isJoin));
  if (!chain) {
    return (
      <>
        <Tabs active="controls" actions={actions} />
        <div className="ecols nodecols">
          <BlockCard view={view} actions={actions} ask={ask} />
          <ParamsBox view={view} picker={picker} data={data} actions={actions} ask={ask} list={list} />
        </div>
      </>
    );
  }
  return (
    <>
      <Tabs active="controls" actions={actions} />
      <div className="ecols">
        <div className="ebox cats"><div className="erows"><PickerCategories picker={picker} actions={actions} className="erow" /></div></div>
        <div className="ebox elist">
          <div className="ehead"><PickerHead picker={picker} actions={actions} /></div>
          <div className="erows"><PickerRows picker={picker} actions={actions} /></div>
        </div>
        <ParamsBox view={view} picker={picker} data={data} actions={actions} ask={ask} list={list} />
      </div>
    </>
  );
}
