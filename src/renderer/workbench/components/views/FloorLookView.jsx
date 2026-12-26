import { useOptionalWorkbench } from '../../WorkbenchContext.jsx';
import ArtPacksView from '../../../shared/components/FloorPacks/ArtPacksView.jsx';
import FloorChip from '../../../shared/components/FloorPacks/FloorChip.jsx';
import FallbackImage from '../../../shared/components/FallbackImage.jsx';

const SEARCH = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/></svg>';
const SCOPE_WORDS = {block: 'This block', preset: 'This preset', defaults: 'Defaults', packs: 'Art packs'};

function Say({tokens = []}) {
  return tokens.map((token, index) => token.b
    ? <b key={index}>{token.b}</b>
    : <span key={index}>{token.t}</span>);
}

export default function FloorLookView({data, actions} = {}) {
  const context = useOptionalWorkbench();
  const model = data || (context && context.ui.lookView);
  const act = actions || (context && context.actions.current) || {};
  if (!model) return null;
  const grid = model.grid;
  const doOp = op => act.lookDo && act.lookDo(op);
  const sceneOp = (name, cell) => {
    const op = {kind: 'scene', scope: grid.scope, name};
    if (grid.scope === 'block') op.key = grid.key;
    if (grid.scope === 'default') op.category = grid.category;
    return op;
  };
  return (
    <div className="flfull">
      <div className="left">
        <div className="flstage big" style={{backgroundImage: model.stage.background}}>
          {model.stage.pictureUrls.length ? <FallbackImage urls={model.stage.pictureUrls} alt="" /> : null}
          <div className="cap"><b>{model.stage.title}</b><small>{model.stage.sub}</small></div>
        </div>
        <span className="note2">A small tile in the header goes back to the chain with that block.</span>
        <div className="cpics">
          <div><b>Pictures of your captures</b><small>What the Floor shows for each of the {model.capturePictures.count} · chosen in the NAM library</small></div>
          {model.capturePictures.items.map(item => (
            <FallbackImage key={item.slot} urls={item.urls} small loading="lazy"
              title={item.name + ' (slot ' + item.slot + ')'} alt="" />
          ))}
        </div>
      </div>
      <div className={'flpanel' + (model.scope === 'packs' ? ' packs' : '')}>
        <div className="fltop">
          <div className="flscope">
            {model.scopes.map(scope => (
              <span key={scope} style={{display: 'contents'}}>
                {scope === 'packs' ? <span className="div" /> : null}
                <button className={model.scope === scope ? 'on' : ''}
                  onClick={() => act.lookScope && act.lookScope(scope)}>
                  {SCOPE_WORDS[scope]}
                  {scope === 'packs' ? <span className="ap-tabdot" hidden={!model.packsDot} /> : null}
                </button>
              </span>
            ))}
          </div>
          <span className="sp" />
          {model.topActions.map(action => (
            <button key={action.label} className={action.primary ? 'btn pri' : 'btn'} title={action.title}
              onClick={() => doOp(action.op)}>{action.label}</button>
          ))}
          <FloorChip send={act.floorAsk} state={model.floor}
            onOpenPacks={() => act.lookScope && act.lookScope('packs')} />
        </div>
        {model.scope === 'packs' ? (
          <div className="flpacks"><ArtPacksView send={act.floorAsk} state={model.floor} /></div>
        ) : (
          <>
            <div className="flsay">
              <Say tokens={model.say} />
              {model.adoptName ? (
                <> A look was kept at this number for “{model.adoptName}”.{' '}
                  <button className="linkish" onClick={() => doOp({kind: 'adoptPreset'})}>Use it for this preset</button>
                </>
              ) : null}
            </div>
            {model.what && model.what.type === 'kinds' ? (
              <div className="flkinds">
                {model.what.items.map(item => (
                  <button key={item.key} className={item.on ? 'on' : ''} title={item.title}
                    onClick={() => act.lookKind && act.lookKind(item.key)}>
                    {item.label}{item.changed ? <i /> : null}
                  </button>
                ))}
              </div>
            ) : null}
            {model.what && model.what.type === 'preset' ? (
              <div className="flwhat">
                <button className={'on' + (model.what.whole ? ' changed' : '')}>
                  <i style={{backgroundImage: model.what.background ? 'url("' + model.what.background + '")' : ''}} />
                  <span><b>Background</b><small>{model.what.label}</small></span>
                </button>
              </div>
            ) : null}
            {model.what && model.what.type === 'parts' ? (
              <div className="flwhat">
                {model.what.items.map(part => (
                  <button key={part.id} className={(model.part === part.id ? 'on' : '') + (part.changed ? ' changed' : '')}
                    onClick={() => act.lookPart && act.lookPart(part.id)}>
                    {part.background !== undefined
                      ? <i style={{backgroundImage: part.background ? 'url("' + part.background + '")' : ''}} />
                      : <FallbackImage urls={part.urls} small loading="lazy" alt="" />}
                    <span><b>{part.words}</b><small>{part.now}</small></span>
                  </button>
                ))}
              </div>
            ) : null}
            {grid && grid.type === 'scenes' ? (
              <div className="flgrid">
                {grid.cells.map(cell => (
                  <button key={cell.name === null ? 'none' : cell.name}
                    className={(cell.current ? 'on' : '') + (cell.name === null ? ' none' : '')}
                    title={cell.title || undefined} style={cell.thumb ? {backgroundImage: 'url("' + cell.thumb + '")'} : undefined}
                    onClick={() => act.lookDo && act.lookDo({
                      kind: 'scene', scope: grid.scope, name: cell.name,
                      ...(grid.scope === 'block' ? {key: grid.key} : {}),
                      ...(grid.scope === 'default' ? {category: grid.category} : {}),
                    })}>
                    <span>{cell.label}</span>
                    {cell.marked ? <em>{cell.mark}</em> : null}
                  </button>
                ))}
              </div>
            ) : null}
            {grid && grid.type === 'pictures' ? (
              <div className="flpics">
                <label className="search">
                  <span style={{display: 'contents'}} dangerouslySetInnerHTML={{__html: SEARCH}} />
                  <input id="lookSearch" type="search" placeholder="Search the pictures" spellCheck={false}
                    autoComplete="off" value={grid.query}
                    onChange={event => act.lookFind && act.lookFind(event.target.value)} />
                </label>
                <div className="cells">
                  {grid.cells.map(cell => (
                    <button key={cell.id} className={cell.on ? 'on' : ''} title={cell.name}
                      onClick={() => doOp({kind: 'picture', id: cell.id})}>
                      <FallbackImage urls={cell.urls} small loading="lazy" alt="" />
                    </button>
                  ))}
                  {grid.empty ? <p>Nothing matches that search.</p> : null}
                </div>
              </div>
            ) : null}
            <div className="flfoot">
              <span>{model.foot.text}</span>
              {model.foot.action ? <span className="sp" /> : null}
              {model.foot.action ? (
                <button className="linkish" onClick={() => doOp(model.foot.action.op)}>{model.foot.action.label}</button>
              ) : null}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
