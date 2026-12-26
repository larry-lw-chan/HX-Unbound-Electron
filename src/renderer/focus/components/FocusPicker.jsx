import { useEffect, useRef } from 'react';
import FallbackImage from '../../shared/components/FallbackImage.jsx';
import { useFocus } from '../FocusContext.jsx';
import { useFocusLook } from '../hooks/useFocusLook.js';

function Row({urls, note, current, onClick, children}) {
  return (
    <button className={'row' + (current ? ' cur' : '')} onClick={onClick}>
      <FallbackImage urls={urls} small alt="" />
      <span>{children}</span>
      <small>{note || ''}</small>
    </button>
  );
}

export default function FocusPicker() {
  const {catalog, state, picking, pickedKind, pickerQuery, dispatch, ask} = useFocus();
  const look = useFocusLook();
  const block = picking && look && look.current();
  const rowsRef = useRef(null), searchRef = useRef(null);

  useEffect(() => {
    if (!picking || picking === 'capture') return undefined;
    const timer = setTimeout(() => searchRef.current && searchRef.current.focus(), 60);
    return () => clearTimeout(timer);
  }, [picking]);
  useEffect(() => { if (rowsRef.current) rowsRef.current.scrollTop = 0; }, [pickerQuery, pickedKind, picking]);

  if (!block || !picking) {
    return (
      <aside className="picker" id="picker" aria-label="Choose" inert>
        <header><h2 id="pickerTitle" /><button id="pickerClose">Close</button></header>
        <input id="pickerSearch" type="search" placeholder="Search every model" autoComplete="off" spellCheck="false" />
        <div className="kinds" id="pickerKinds" /><div className="rows" id="pickerRows" />
      </aside>
    );
  }

  const lists = catalog.lists || [], captures = state.captures || [];
  const query = picking === 'capture' ? '' : pickerQuery.trim().toLowerCase();
  const captureUrls = c => ((catalog.captures && catalog.captures.pictures) || [])
    .map(url => url.replace('{icon}', encodeURIComponent(c.icon || '')));
  const taken = look.capture(block);
  const close = () => dispatch({type: 'close-picker'});
  const chooseCapture = c => {
    ask('capture', {dsp: block.dsp, id: block.id, slot: c.slot});
    close();
  };
  const captureRow = c => (
    <Row key={'capture:' + c.slot} urls={captureUrls(c)} note={query ? look.namKind(c) : 'slot ' + c.slot}
      current={!!taken && taken.slot === c.slot} onClick={() => chooseCapture(c)}>
      {c.name}
    </Row>
  );
  const modelRow = (symbol, note, folder) => {
    const m = catalog.models[symbol];
    const version = m.stereo && folder === 'Stereo' ? true : m.stereo && folder === 'Mono' ? false : null;
    const choice = version === null ? {symbol} : {symbol, stereo: version};
    const current = symbol === block.model && (version === null || version === (block.stereo === true));
    return (
      <Row key={symbol + (version === null ? '' : ':' + version)} urls={m.pictures} note={note} current={current}
        onClick={() => { ask('model', {dsp: block.dsp, id: block.id, ...choice}); close(); }}>
        {m.name}
      </Row>
    );
  };

  const body = [];
  if (query) {
    for (const group of lists) for (const folder of group.folders) for (const symbol of folder.models) {
      const m = catalog.models[symbol];
      if (m.name.toLowerCase().includes(query)) {
        body.push(modelRow(symbol, group.name + (folder.name ? ', ' + folder.name : ''), folder.name));
      }
    }
    body.push(...captures.filter(c => c.name.toLowerCase().includes(query)).map(captureRow));
    body.splice(80);
    if (!body.length) body.push(<p key="none">Nothing matches that search.</p>);
  } else if (picking === 'capture' || pickedKind === 'NAM') {
    for (const kind of look.namKinds()) {
      const mine = captures.filter(c => look.namKind(c) === kind.name);
      if (!mine.length) continue;
      body.push(<h3 key={'kind:' + kind.name}>{kind.name}</h3>, ...mine.map(captureRow));
    }
    if (!body.length) body.push(<p key="none">No capture on the Floor yet. Put one there from the NAM tab.</p>);
  } else {
    const group = lists.find(g => g.name === pickedKind) || lists[0];
    for (const folder of (group ? group.folders : [])) {
      if (group.folders.length > 1) body.push(<h3 key={'folder:' + folder.name}>{folder.name}</h3>);
      body.push(...folder.models.map(symbol => modelRow(symbol, '', folder.name)));
    }
  }

  return (
    <aside className="picker open" id="picker" aria-label="Choose">
      <header>
        <h2 id="pickerTitle">{picking === 'capture' ? 'Captures on the Floor' : 'Change the model'}</h2>
        <button id="pickerClose" onClick={close}>Close</button>
      </header>
      <input ref={searchRef} id="pickerSearch" type="search" placeholder="Search every model" autoComplete="off"
        spellCheck="false" hidden={picking === 'capture'} value={pickerQuery}
        onChange={event => dispatch({type: 'picker-query', query: event.target.value})} />
      <div className="kinds" id="pickerKinds" hidden={picking === 'capture'}>
        {picking === 'model' ? [...lists, {name: 'NAM', tint: [176, 112, 224]}].map(group => (
          <button key={group.name} className={!query && group.name === pickedKind ? 'on' : ''}
            style={{'--k': group.tint.join(' ')}}
            onClick={() => dispatch({type: 'picker-kind', kind: group.name})}>{group.name}</button>
        )) : null}
      </div>
      <div className="rows" id="pickerRows" ref={rowsRef}>{body}</div>
    </aside>
  );
}
