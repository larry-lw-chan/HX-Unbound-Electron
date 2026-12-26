import { useWorkbench } from '../WorkbenchContext.jsx';
import FallbackImage from '../../shared/components/FallbackImage.jsx';
import FloorLookView from './views/FloorLookView.jsx';
import LevelsView from './views/LevelsView.jsx';

function Buttons({data, actions}) {
  return (
    <div className="btnrow">
      <button className="btn" onClick={() => actions && actions.setView && actions.setView('expand', data.half)}>⤢ Full view</button>
      <button className="btn" title="Close (Esc)" onClick={() => actions && actions.setView && actions.setView('close', data.half)}>✕ Close</button>
    </div>
  );
}

function LookCard({data, actions}) {
  const look = data.look;
  return (
    <>
      <h5 className="flhead"><span>Floor look</span><span>{data.demo ? 'Visible in this demo' : 'On the Floor and in Focus Mode'}</span></h5>
      <div className="flstage" style={{backgroundImage: look.stage.background}}>
        {look.stage.pictureUrls.length ? <FallbackImage urls={look.stage.pictureUrls} alt="" /> : null}
        <div className="cap"><b>{look.stage.title}</b><small>{look.stage.sub}</small></div>
      </div>
      <span className="hint">Click a block in the chain to see it here on its scene.</span>
      <Buttons data={data} actions={actions} />
    </>
  );
}

function ToolCard({data, actions}) {
  return (
    <>
      <div className="bigicon" style={{width: 64, height: 64, margin: '10px auto 4px'}}
        dangerouslySetInnerHTML={{__html: data.icon || ''}} />
      <div><h4>{data.title}</h4><p>{data.line}</p></div>
      <span className="hint">{data.hint}</span>
      <Buttons data={data} actions={actions} />
    </>
  );
}

export default function WorkbenchTool() {
  const {ui, actions} = useWorkbench();
  const tool = ui.tool;
  const half = ui.view && ui.view.half;
  return (
    <section className={'tool' + (tool && tool.half === 'look' ? ' look' : '')} id="tool" aria-label="A tool under the chain" hidden={!tool}>
      <div className="card" id="toolCard">
        {tool ? (tool.look ? <LookCard data={tool} actions={actions} /> : <ToolCard data={tool} actions={actions} />) : null}
      </div>
      <div className="tbody" id="toolBody">
        {half === 'look' && ui.lookView ? <FloorLookView data={ui.lookView} actions={actions} half /> : null}
        {half === 'level' && ui.levelsView ? <LevelsView data={ui.levelsView} actions={actions} /> : null}
      </div>
    </section>
  );
}
