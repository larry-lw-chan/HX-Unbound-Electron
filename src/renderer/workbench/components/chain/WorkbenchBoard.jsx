import { createPortal } from 'react-dom';
import FallbackImage from '../../../shared/components/FallbackImage.jsx';
import { WORKBENCH_NOTE_GAP, workbenchNoteRoom } from '../../logic/index.js';
import { useChainDrag } from '../../hooks/useChainDrag.js';
import { useOptionalWorkbench } from '../../WorkbenchContext.jsx';

const X0 = 74, R = 14;
const JACK = '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 16h8"/><rect x="12" y="12" width="10" height="8" rx="2"/><path d="M22 14.5h4.5M22 17.5h4.5"/><path d="M4 16c0-6 4-9 9-9"/></svg>';
const SPLIT = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 8h4l4-4h4M6 8l4 4h4"/></svg>';
const MIX = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 8h-4L6 4H2M10 8l-4 4H2"/></svg>';
const FLOOR = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="2" y="6" width="16" height="9" rx="1.5"/><circle cx="6" cy="12" r="1"/><circle cx="10" cy="12" r="1"/><circle cx="14" cy="12" r="1"/><path d="M5 8.5h6"/></svg>';
const PIN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4h6l-1 6 3 3v2H7v-2l3-3-1-6z"/><path d="M12 15v5"/></svg>';

function geometry(width) {
  const end = Math.max(X0 + 8 * 90, width - 74), step = (end - X0) / 8, tile = Math.min(105, step - 18);
  return {width, end, step, tile, px: k => X0 + step * k + (step - tile) / 2, gap: k => X0 + step * k};
}

function PreviewBanner({preview, actions, ask}) {
  const free = preview.free || [];
  return (
    <div className="pvbanner">
      <span className="dot" />
      <b>Previewing {preview.tone}{preview.blockName ? ' on ' + preview.blockName + ', Path ' + (preview.blockDsp + 1) : ''}</b>
      <small>Nothing is saved.</small><span className="sp" />
      <button className="btn sm" title="Open TONE3000 again" onClick={() => actions.chainBackTone()}>Back to TONE3000</button>
      <button className="btn sm pri" style={{'--c': '176 112 224'}} disabled={!free.length}
        title={free.length ? 'Load it into slot ' + free[0] + ' (the lowest free one) and keep it on this block. The preset is not saved.' : 'No free slot on the Floor: free one in the NAM library first.'}
        onClick={() => ask('tray', {do: 'save', trial: preview.trial, slot: free[0]})}>Load on Floor</button>
      {!preview.kept ? <button className="btn sm" onClick={() => ask('tray', {do: 'keep', trial: preview.trial})}>Keep on this PC</button> : null}
      <button className="btn sm stop" title="End the preview: the block plays its own capture again" onClick={() => ask('tray', {do: 'end', trial: preview.trial})}>Stop</button>
    </div>
  );
}

function FlowHead({dsp}) {
  return (
    <div className="flowhead"><span>Signal flow</span><span className="sp" />
      {[0, 1].map(k => (
        <span key={k} className="dspm">DSP {k + 1}{' '}
          <b className="num">{dsp[k] ? dsp[k].share + '%' : '—'}</b>
          {dsp[k] ? <span className={'meter ' + (dsp[k].level || '')}><i style={{width: Math.min(100, dsp[k].share) + '%'}} /></span> : null}
        </span>
      ))}
    </div>
  );
}

function StageHead({stage, actions}) {
  if (!stage) return null;
  return (
    <div className="stagehead">
      <button className="glassbtn" title="The scene behind the gear: Floor look (this preset’s own, else its kind’s default)" onClick={() => actions.chainScene()}>
        <span style={{display: 'contents'}} dangerouslySetInnerHTML={{__html: FLOOR}} />
        Scene: {stage.name || 'none'}
      </button>
      <button className={'glassbtn scenepin' + (stage.pinned ? ' on' : '')} aria-pressed={stage.pinned} aria-label="One scene for this preset"
        title={stage.pinned ? 'One scene for this preset. Click to let the scene follow the picked block.' : 'The scene follows the picked block. Click to keep one scene for this preset.'}
        onClick={() => actions.chainToggleScenePin()} dangerouslySetInnerHTML={{__html: PIN}} />
    </div>
  );
}

export default function WorkbenchBoard({data: given, actions, ask} = {}) {
  const context = useOptionalWorkbench();
  const model = given || (context && context.ui.board);
  const act = actions || (context && context.actions) || {};
  const send = ask || (context && context.ask);
  const {drag, beginBlock, beginNode, justDragged} = useChainDrag({
    onMove: (block, target) => act.chainMove && act.chainMove(block, target),
    onMoveNode: (dsp, id, gap) => act.chainMoveNode && act.chainMoveNode(dsp, id, gap),
  });
  const libraryDrag = context && context.ui.libraryDrag;
  if (!model) return <section className="board" id="board" aria-label="Signal chain" />;
  const data = model;
  const {layout, width, sizes} = data;
  const g = geometry(width);
  const two = YB => YB;
  const targetKey = t => t ? t.dsp + '|' + t.lane + '|' + t.place : '';
  const nowKey = data.nowKey;
  const dragging = !!drag || !!libraryDrag;

  const tile = (block, place, y, lane) => {
    if (!block) return null;
    const on = (block.block.dsp + '|' + block.block.id) === nowKey;
    const previewing = data.preview && data.preview.blockKey === block.block.dsp + '|' + block.block.id;
    const libraryOver = libraryDrag && libraryDrag.target && libraryDrag.target.kind === 'tile'
      && libraryDrag.target.dsp === block.block.dsp && libraryDrag.target.id === block.block.id;
    const className = 'tile' + (block.enabled ? '' : ' off') + (on ? ' on' : '') + (block.block.id === 'pending' ? ' coming' : '')
      + (previewing ? ' previewing' : '') + (layout === 'stage' && block.gear ? ' ' + block.gear.join(' ') : '')
      + (block.isNam ? ' nam-drop' : '') + (/\bImpulseResponse/.test(block.block.model || '') ? ' ir-drop' : '')
      + (libraryOver ? ' over' : '');
    return (
      <button key={block.block.id + '@' + place} className={className}
        style={{'--c': block.tint.join(' '), left: g.px(place) + 'px', top: y - sizes.TILE_TOP + 'px', width: g.tile + 'px', height: sizes.TILE_H + 'px'}}
        data-dsp={block.block.dsp} data-lane={lane} data-place={place} data-id={block.block.id}
        title={block.name + (block.taken ? ' (' + block.engine + ')' : '') + (block.enabled ? '' : ', bypassed')}
        onClick={() => { if (!justDragged.current) act.chainSelect(block.block); }}
        onPointerDown={event => beginBlock(event, block.block)}>
        <span className={'led' + (block.enabled ? '' : ' off')} />
        <FallbackImage className="pic" urls={block.pictures} small={layout !== 'stage'} loading="lazy" alt="" />
        <div className="strip">{block.name}<small>{block.kind}</small></div>
        {previewing ? <span className="pvtag">PREVIEW</span> : null}
      </button>
    );
  };

  const slot = (place, y, lane, path, offered = false) => {
    const pick = data.pickingPlace;
    const picked = pick && pick.dsp === path.dsp && pick.lane === lane && pick.place === place;
    const target = drag && drag.target && drag.target.dsp === path.dsp && drag.target.lane === lane && drag.target.place === place;
    const libraryTarget = libraryDrag && libraryDrag.target && libraryDrag.target.kind === 'slot'
      && libraryDrag.target.dsp === path.dsp && libraryDrag.target.lane === lane && libraryDrag.target.place === place;
    const offPath = libraryDrag && !libraryDrag.allowed.includes(path.dsp);
    return (
      <button key={'slot' + path.dsp + ':' + lane + ':' + place} className={'slot spot' + (picked ? ' picking' : '') + (offered ? ' offered' : '') + (target || libraryTarget ? ' over' : '') + (offPath ? ' off-path' : '')}
        style={{left: g.px(place) + g.tile / 2 + 'px', top: y + 'px', visibility: offered && !dragging ? 'hidden' : undefined}}
        data-dsp={path.dsp} data-lane={lane} data-place={place}
        title={'Add a block here (Path ' + (path.dsp + 1) + ', lane ' + (lane ? 'B' : 'A') + ', place ' + (place + 1) + ')'}
        aria-label={'Add a block here (Path ' + (path.dsp + 1) + ', lane ' + (lane ? 'B' : 'A') + ', place ' + (place + 1) + ')'}
        onClick={() => act.chainPlace(path.dsp, lane, place)}>+</button>
    );
  };

  const io = (end, y, right) => {
    if (!end) return null;
    return (
      <button key={(right ? 'o' : 'i') + end.view.block.id} className={'tile io' + ((end.view.block.dsp + '|' + end.view.block.id) === nowKey ? ' on' : '')}
        style={{left: (right ? width - 64 : 0) + 'px', top: y - 40 + 'px'}}
        title={(end.view.block.id.startsWith('input') ? 'Input: ' : 'Output: ') + (end.name || 'none')}
        onClick={() => act.chainSelect(end.view.block)}>
        <span style={{display: 'contents', transform: right ? 'scaleX(-1)' : undefined}} dangerouslySetInnerHTML={{__html: JACK}} />
        <div className="strip">{end.name || '—'}</div>
      </button>
    );
  };

  const node = (block, which, p, x, y) => {
    if (!block) return null;
    return (
      <span key={which} className={'node movable' + ((block.block.dsp + '|' + which) === nowKey ? ' on' : '')}
        style={{left: g.gap(x) + 'px', top: y + 'px'}}
        title={(which === 'split' ? block.name : 'Mixer') + ': click for its settings, drag it left or right along the path.'}
        dangerouslySetInnerHTML={{__html: which === 'split' ? SPLIT : MIX}}
        onPointerDown={event => beginNode(event, p, which)}
        onClick={() => { if (!justDragged.current) act.chainSelect({dsp: p.dsp, id: which}); }} />
    );
  };

  const note = (block, which, p, x, y) => {
    if (!block) return null;
    const room = workbenchNoteRoom(which, g.gap(x), width, sizes.TAG);
    if (!room) return null;
    const left = which === 'split' ? g.gap(x) - WORKBENCH_NOTE_GAP : g.gap(x) + WORKBENCH_NOTE_GAP;
    return (
      <div key={which + 'note'} className={'note' + (which === 'split' ? ' r' : '')}
        style={{left: left + 'px', top: y + 'px', maxWidth: room + 'px'}}
        title={(which === 'split' ? block.name : 'Mixer') + ': ' + block.note}>
        <b>{which === 'split' ? block.name : 'Mixer'}</b><small>{block.note}</small>
      </div>
    );
  };

  const paths = data.paths.map(p => {
    const bl = !!p.b;
    const wires = [`M32 ${sizes.YA}H${width - 32}`];
    const children = [];
    if (bl) {
      wires.push(`M${p.inputB ? '32 ' + sizes.YB : g.gap(p.from) + ' ' + sizes.YA + 'V' + (sizes.YB - R) + 'Q' + g.gap(p.from) + ' ' + sizes.YB + ' ' + (g.gap(p.from) + R) + ' ' + sizes.YB}${p.outputB ? 'H' + (width - 32) : 'H' + (g.gap(p.to) - R) + 'Q' + g.gap(p.to) + ' ' + sizes.YB + ' ' + g.gap(p.to) + ' ' + (sizes.YB - R) + 'V' + sizes.YA}`);
      for (let k = p.from; k < p.to; k++) children.push(p.b[k] ? tile(p.b[k], k, sizes.YB, 1) : slot(k, sizes.YB, 1, p));
      if (p.inputB) children.push(io(p.inputB, sizes.YB, false));
      else if (p.split) { children.push(node(p.split, 'split', p, p.from, sizes.YA)); children.push(note(p.split, 'split', p, p.from, sizes.YB)); }
      if (p.outputB) children.push(io(p.outputB, sizes.YB, true));
      else if (p.join) { children.push(node(p.join, 'join', p, p.to, sizes.YA)); children.push(note(p.join, 'join', p, p.to, sizes.YB)); }
    }
    p.a.forEach((block, k) => children.push(block ? tile(block, k, sizes.YA, 0) : slot(k, sizes.YA, 0, p)));
    if (!bl) {
      children.push(<div key="laneb-hint" className="laneb-hint offered" style={{top: sizes.YB + 'px', visibility: dragging ? 'visible' : 'hidden'}} />);
      for (let k = 0; k < 8; k++) children.push(slot(k, sizes.YB, 1, p, true));
    }
    if (p.input) children.push(io(p.input, sizes.YA, false));
    if (p.output) children.push(io(p.output, sizes.YA, true));
    const share = data.dsp[p.dsp] ? data.dsp[p.dsp].share : null;
    return (
      <div className="path" key={p.dsp}>
        <div className="tag" title={bl ? 'Lanes ' + (p.dsp + 1) + 'A and ' + (p.dsp + 1) + 'B' : ''}>
          <b>Path {p.dsp + 1}</b>
          <small className="num">DSP {p.dsp + 1}{share === null ? '' : ' · ' + share + '%'}</small>
          {share !== null ? <span className={'meter ' + (data.dsp[p.dsp].level || '')}><i style={{width: Math.min(100, share) + '%'}} /></span> : null}
        </div>
        <div className="grid8" data-two={bl ? '1' : ''} data-step={g.step}
          style={{height: ((bl ? sizes.YB : sizes.YA) + sizes.TILE_H - sizes.TILE_TOP) + 'px', '--col': Math.max(60, Math.floor(g.step) - 8) + 'px'}}>
          <svg>{wires.map((d, index) => <path key={index} className={index ? 'b' : undefined} d={d} />)}</svg>
          {children}
        </div>
      </div>
    );
  });

  return (
    <section className={'board' + (dragging ? ' dragging' : '') + (libraryDrag ? ' ' + libraryDrag.dragClass : '')} id="board" aria-label="Signal chain" style={{'--gh': sizes.TILE_TOP + 'px'}}>
      {data.preview ? <PreviewBanner preview={data.preview} actions={act} ask={send} /> : null}
      {layout === 'stage' ? <StageHead stage={data.stage} actions={act} /> : null}
      {layout === 'classicplus' ? <FlowHead dsp={data.dsp} /> : null}
      {paths}
      {drag && drag.kind === 'block' && createPortal(
        <div className={'ghost' + (drag.target ? ' aimed' : '')} style={{'--c': (drag.block && drag.block.tint || []).join(' '),
          left: (drag.x - drag.grabX) + 'px', top: (drag.y - drag.grabY) + 'px'}}>
          <FallbackImage urls={drag.block && drag.block.pictures} alt="" />
        </div>,
        document.body,
      )}
      {libraryDrag && createPortal(
        <div className={'ghost' + (libraryDrag.target ? ' aimed' : '')} style={{'--c': (libraryDrag.tint || []).join(' '),
          left: (libraryDrag.x - 46) + 'px', top: (libraryDrag.y - 46) + 'px'}}>
          {libraryDrag.which === 'captures'
            ? <FallbackImage urls={libraryDrag.pictureUrls} alt="" />
            : <span className="irwave" dangerouslySetInnerHTML={{__html: libraryDrag.irIcon}} />}
        </div>,
        document.body,
      )}
    </section>
  );
}
