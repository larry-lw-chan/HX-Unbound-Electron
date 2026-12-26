import { Fragment } from 'react';
import { useWorkbench } from '../WorkbenchContext.jsx';
import FallbackImage from '../../shared/components/FallbackImage.jsx';
import PresetGridView from './views/PresetGridView.jsx';
import FloorLookView from './views/FloorLookView.jsx';
import LevelsView from './views/LevelsView.jsx';
import LibraryView from './views/LibraryView.jsx';
import Tone3000View from './views/Tone3000View.jsx';

const boot = typeof window !== 'undefined' ? (window.__HX_BOOT__ || {}) : {};

function Waiting({children}) {
  return <div className="waiting">{children}</div>;
}

export default function WorkbenchView() {
  const {ui, actions, ask, confirm, tone} = useWorkbench();
  const header = ui.viewHeader;
  const act = actions || {};
  const full = (ui.view && ui.view.full) || '';
  let view = null;
  if (full === 'presets') view = ui.presetGrid ? <PresetGridView grid={ui.presetGrid} actions={act} /> : <Waiting>Reading the presets…</Waiting>;
  else if (full === 'look') view = ui.lookView ? <FloorLookView data={ui.lookView} actions={act} /> : <Waiting>Reading the looks…</Waiting>;
  else if (full === 'level') view = ui.levelsView ? <LevelsView data={ui.levelsView} actions={act} /> : <Waiting>Opening Levels…</Waiting>;
  else if (full === 'library') view = ui.libraryView ? <LibraryView data={ui.libraryView} actions={act} ask={ask} confirm={confirm} /> : <Waiting>Reading the library…</Waiting>;
  else if (full === 'tone') view = (
    <Tone3000View tone={tone || {}} ask={ask} demo={!!boot.demo} actions={act}
      onOpenLibrary={() => act.setView && act.setView('open', 'library')} tray={ui.toneView} />
  );
  return (
    <section className="vw" id="vw" hidden={!header}>
      <header className="vhead" id="vhead">
        {header ? (
          <>
            <h2>{header.title}</h2>
            <span className="sub">{header.sub}</span>
            <span className="sp" />
            <div className="mini">
              {(ui.mini || []).map(row => (
                <Fragment key={row.dsp}>
                  <small>Path {row.dsp + 1}</small>
                  {row.blocks.map(block => (
                    <button key={block.block.id} className={(block.enabled ? '' : 'off') + (block.on ? ' on' : '') + (block.tgt ? ' tgt' : '')}
                      style={{'--c': block.tint.join(' ')}}
                      title={block.name + (block.tgt ? ' (the preview plays on this block)' : '') + ': back to the chain with this block'}
                      onClick={() => act.miniSelect && act.miniSelect(block.block)}>
                      <FallbackImage urls={block.pictures} small alt="" />
                    </button>
                  ))}
                </Fragment>
              ))}
            </div>
            {header.canShrink ? (
              <button className="btn" onClick={() => act.setView && act.setView('shrink')}>
                <span style={{display: 'contents'}} dangerouslySetInnerHTML={{__html: header.shrinkIcon}} />
                {header.shrinkWords}
              </button>
            ) : null}
            <button className="btn" onClick={() => act.setView && act.setView('back')}
              title="Back to the chain (Esc)">
              <span style={{display: 'contents'}} dangerouslySetInnerHTML={{__html: header.backIcon}} />
              Back to the chain
            </button>
          </>
        ) : null}
      </header>
      <div className="vbody" id="vbody">{view}</div>
    </section>
  );
}
