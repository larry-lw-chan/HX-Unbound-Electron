import { useCallback, useEffect, useRef } from 'react';
import FallbackImage from '../../shared/components/FallbackImage.jsx';
import ArtPacksView from '../../shared/components/FloorPacks/ArtPacksView.jsx';
import FloorChip from '../../shared/components/FloorPacks/FloorChip.jsx';
import { tabDot } from '../../floor_packs/index.js';
import { useFocus } from '../FocusContext.jsx';
import { useFocusLook } from '../hooks/useFocusLook.js';

function SceneGrid({catalog, view, now, pick, marked = null, mark = 'Default', none = null}) {
  return (
    <div className="scenes">
      {none ? (
        <button className={now ? '' : 'cur'} onClick={() => pick(null)}><div className="none">{none}</div></button>
      ) : null}
      {Object.entries(catalog.scenes || {}).map(([name, sc]) => (
        <button key={name} className={(name === now ? 'cur' : '') + (name === marked ? ' start' : '')}
          title={name === marked ? 'Where these blocks start. Click to put it back.' : undefined}
          onClick={() => pick(name)}>
          <img alt="" loading="lazy" src={view.sceneThumb(name)} />
          <span>{sc.name}</span>
          {name === marked ? <i>{mark}</i> : null}
        </button>
      ))}
    </div>
  );
}

function Heading({text, note, action}) {
  return (
    <h3>
      {text}
      {note ? <small>{note}</small> : null}
      {action ? <button onClick={action[1]}>{action[0]}</button> : null}
    </h3>
  );
}

export default function FocusLookPanel() {
  const focus = useFocus();
  const {catalog, state, look: settings, lookOpen, lookTab, lookPart, lookKind, lookFind,
    floor, floorPreview, dispatch, ask} = focus;
  const view = useFocusLook();
  const block = view.current();
  const pane = useRef(null);
  const floorAsk = useCallback((doing, more) => ask('floor', {do: doing, ...(more || {})}), [ask]);
  const openPacks = useCallback(() => dispatch({type: 'look-tab', tab: 'packs'}), [dispatch]);
  const presetKey = view.presetKey();
  const mine = view.presetLook();
  const note = presetKey && mine
    ? "This preset's look shows here, and on the Floor once HX Edit closes."
    : 'Save writes the defaults to the file the Floor reads at its next picture update.';
  const at = `${lookTab}|${presetKey}|${block ? block.dsp + ':' + block.id : ''}`;
  const prevAt = useRef(at);
  useEffect(() => {
    if (!pane.current || prevAt.current === at) return;
    prevAt.current = at;
    pane.current.scrollTop = 0;
  }, [at]);

  const change = more => ask('look', {scope: 'block', preset: view.presetRef(), key: view.blockKey(block), ...more});

  const blockTab = () => {
    if (!block || !presetKey) {
      return <p className="lead">{block ? 'HX Edit has not said which preset this is yet.' : 'Select a block above to change its look.'}</p>;
    }
    const m = view.model(block), taken = view.capture(block), from = view.sceneOf(block);
    const under = (mine && view.usable(mine.scene)) || view.defaultScene(block);
    const given = view.givenPicture(block), shownId = given || view.ownPictureId(block);
    const own = view.ownLook(block);
    const allPics = Object.entries(catalog.pictures || {});
    const query = String(lookFind || '').trim().toLowerCase();
    const group = view.isNam(block) ? 'NAM' : m.category;
    const pictureList = (query ? allPics : allPics.filter(([id, p]) => p.group === group || id === shownId)).slice(0, 80);
    return (
      <>
        <p className="who">{taken ? taken.name : m.name}<span>in {view.presetTitle()}</span></p>
        <p className="lead">Only this block, only in this preset. Everything else keeps its look.</p>
        <div className="parts">
          <button className={from.from === 'own' ? 'changed' : ''} aria-selected={lookPart === 'scene'}
            onClick={() => dispatch({type: 'look-part', part: 'scene'})}>
            <img className="bg" alt="" src={view.sceneThumb(from.name) || undefined} />
            <span><b>Background</b><small>{catalog.scenes[from.name] ? catalog.scenes[from.name].name : ''}</small></span>
          </button>
          <button className={given ? 'changed' : ''} aria-selected={lookPart === 'picture'}
            onClick={() => dispatch({type: 'look-part', part: 'picture'})}>
            <FallbackImage urls={view.pictures(block)} small alt="" />
            <span><b>Picture</b><small>{given ? catalog.pictures[given].name : taken ? taken.name : m.name}</small></span>
          </button>
        </div>
        {lookPart === 'scene' ? (
          <>
            <Heading text="Background" note={from.from === 'own' ? 'chosen for this block'
              : from.from === 'preset' ? 'from this preset' : 'the ' + (m.category || 'block') + ' default'}
              action={from.from === 'own' ? [mine && mine.scene ? "Use the preset's" : 'Use the default', () => change({scene: null})] : null} />
            <SceneGrid catalog={catalog} view={view} now={from.name} pick={name => change({scene: name})}
              marked={under} mark={mine && view.usable(mine.scene) ? 'Preset' : 'Default'} />
          </>
        ) : (
          <>
            <Heading text="Picture" note={given ? 'chosen for this block'
              : taken ? "the capture's own picture" : "the model's own picture"}
              action={given ? ['Use its own', () => change({picture: null})] : null} />
            <input type="search" placeholder="Search the pictures" value={lookFind}
              onChange={event => dispatch({type: 'look-find', text: event.target.value})} />
            <div className="pics">
              {pictureList.map(([id, p]) => (
                <button key={id} className={id === shownId ? 'cur' : ''} title={p.name}
                  onClick={() => change({picture: id === view.ownPictureId(block) ? null : id})}>
                  <FallbackImage urls={p.urls} small loading="lazy" alt="" />
                </button>
              ))}
              {!pictureList.length ? <p className="lead">Nothing matches that search.</p> : null}
            </div>
          </>
        )}
      </>
    );
  };

  const presetTab = () => {
    if (!presetKey) return <p className="lead">HX Edit has not said which preset this is yet.</p>;
    const kept = view.keptLook();
    const whole = mine && view.usable(mine.scene);
    return (
      <>
        <p className="who">{view.presetTitle()}</p>
        {kept && !mine ? (
          <p className="lead">A look was saved at this number for "{kept.name}".{' '}
            <button onClick={() => ask('look', {scope: 'preset', preset: view.presetRef(), adopt: true})}>Use it for this preset</button>
          </p>
        ) : null}
        <p className="lead">This preset only. A block with a look of its own keeps it.</p>
        <Heading text="Background" />
        <div className="cats">
          <button className={whole ? 'changed' : ''} aria-expanded={lookKind === 'preset'}
            onClick={() => dispatch({type: 'look-kind', kind: lookKind === 'preset' ? null : 'preset'})}>
            <span>Whole preset</span>
            <img alt="" src={whole ? view.sceneThumb(whole) : undefined} style={whole ? undefined : {visibility: 'hidden'}} />
            <span>{whole ? catalog.scenes[whole].name : 'By kind of block'}</span>
          </button>
          {lookKind === 'preset' ? (
            <SceneGrid catalog={catalog} view={view} now={whole} none="By kind of block"
              pick={name => ask('look', {scope: 'preset', preset: view.presetRef(), scene: name})} />
          ) : null}
        </div>
        <Heading text="Blocks in this preset" />
        <div className="blocks">
          {view.ordered().flat().filter(item => item.id !== 'split' && item.id !== 'join').map(item => {
            const m = view.model(item), taken = view.capture(item), from = view.sceneOf(item);
            return (
              <button key={item.dsp + '|' + item.id}
                className={(item === block ? 'cur' : '') + (from.from !== 'default' ? ' changed' : '')}
                title="Change this block's look"
                onClick={() => {
                  dispatch({type: 'look-tab', tab: 'block'});
                  dispatch({type: 'look-part', part: 'scene'});
                  ask('select', {dsp: item.dsp, id: item.id});
                }}>
                <FallbackImage urls={view.pictures(item)} small className="g" />
                <span><b>{taken ? taken.name : m.name}</b><small>{view.kindOf(item) || 'Block'}</small></span>
                <img className="bg" alt="" loading="lazy" src={view.sceneThumb(from.name) || undefined} />
                <span className={'tag ' + from.from}
                  title={'Its background: ' + (from.from === 'own' ? 'chosen for this block'
                    : from.from === 'preset' ? "this preset's" : 'the default for its kind')}>
                  {from.from === 'own' ? 'Its own' : from.from === 'preset' ? 'Preset' : 'Default'}
                </span>
                <svg viewBox="0 0 8 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M1.5 1.5 6 6l-4.5 4.5" /></svg>
              </button>
            );
          })}
        </div>
        {mine ? <button className="linkish" onClick={() => ask('look', {scope: 'preset', preset: view.presetRef(), clear: true})}>Put this preset back on the defaults</button> : null}
      </>
    );
  };

  const defaultsTab = () => {
    if (!settings) return null;
    let moved = 0;
    const rows = view.defaultScenes().map(([key, label]) => {
      const now = key === 'default' ? view.usable(settings.assign.default)
        : view.usable(settings.assign.category[key]) || view.usable(settings.assign.default);
      const starting = key === 'default' ? settings.factory.default : settings.factory.category[key];
      const changed = !!view.usable(starting) && now !== starting;
      if (changed) moved++;
      return {key, label, now, starting, changed};
    });
    return (
      <>
        <p className="lead">What every preset starts from: one background for each kind of block. The Floor look page edits the same choices.</p>
        <div className="cats">
          {rows.map(row => (
            <span key={row.key} style={{display: 'contents'}}>
              <button className={row.changed ? 'changed' : ''} aria-expanded={lookKind === row.key}
                title={row.changed ? 'Changed from ' + catalog.scenes[row.starting].name + '. Click to choose.' : ''}
                onClick={() => dispatch({type: 'look-kind', kind: lookKind === row.key ? null : row.key})}>
                <span>{row.label}</span>
                <img alt="" loading="lazy" src={view.sceneThumb(row.now) || undefined} />
                <span>{row.now ? catalog.scenes[row.now].name : ''}</span>
              </button>
              {lookKind === row.key ? (
                <SceneGrid catalog={catalog} view={view} now={row.now} marked={row.starting}
                  pick={name => ask('look', {scope: 'default', category: row.key, scene: name})} />
              ) : null}
            </span>
          ))}
        </div>
        <Heading text="Capture pictures" />
        <p className="lead">A NAM capture's picture is chosen on its row in the NAM library. It is the same in every preset unless a preset gives that capture another.</p>
        {moved ? <button className="linkish" onClick={() => ask('look', {scope: 'default', reset: true})}>Put every default back</button> : null}
      </>
    );
  };

  const tabBody = lookTab === 'block' ? blockTab()
    : lookTab === 'preset' ? presetTab()
      : lookTab === 'packs' ? <ArtPacksView send={floorAsk} state={floor} />
        : defaultsTab();

  return (
    <aside className={'look' + (lookOpen ? ' open' : '') + (lookTab === 'packs' ? ' packs' : '')}
      id="look" aria-label="Change look" inert={!lookOpen}>
      <header>
        <h2>Look</h2>
        <FloorChip id="lookChip" send={floorAsk} state={floor} onOpenPacks={openPacks} />
        <button id="lookClose" onClick={() => dispatch({type: 'close-look'})}>Done</button>
      </header>
      <div className="scope" role="tablist">
        {[['block', 'This block'], ['preset', 'This preset'], ['defaults', 'Defaults']].map(([tab, label]) => (
          <button key={tab} role="tab" data-tab={tab} aria-selected={lookTab === tab}
            onClick={() => dispatch({type: 'look-tab', tab})}>{label}</button>
        ))}
        <span className="div" />
        <button role="tab" data-tab="packs" aria-selected={lookTab === 'packs'}
          onClick={() => dispatch({type: 'look-tab', tab: 'packs'})}>
          Art packs<span className="ap-tabdot" hidden={!tabDot(floor)} />
        </button>
      </div>
      <div className="pane" id="lookPane" ref={pane}>{lookOpen ? tabBody : null}</div>
      <footer>
        <p id="lookNote">{note}</p>
        <button className="save" id="lookSave" onClick={() => ask('lookSave')}>Save for the Floor</button>
      </footer>
    </aside>
  );
}
