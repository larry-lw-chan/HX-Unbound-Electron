import { useEffect, useRef, useState } from 'react';
import { ownValueAt, positions, shown, turn } from '../../../shared/controls/format.js';

const CONTROLLERS = {0: 'None', 1: 'EXP Pedal 1', 2: 'EXP Pedal 2', 3: 'EXP Pedal 3', 4: 'Variax Volume', 5: 'Variax Tone',
  ...Object.fromEntries([1, 2, 3, 4, 5, 7, 8, 9, 10, 11].map(n => [n + 5, 'Footswitch ' + n])), 18: 'MIDI CC', 19: 'Snapshots'};
const controllerName = code => CONTROLLERS[code] || 'controller ' + code;
const assigned = c => c.controller !== undefined && c.controller !== 0;
function treeText(value) {
  if (value && typeof value === 'object' && 'unsupportedType' in value) return '(kind ' + value.unsupportedType + ')';
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : value.toFixed(2);
  return value === undefined ? '' : String(value);
}

export default function SnapshotTab({block, params = [], catalog, state, ask}) {
  const held = useRef(new Map());
  const [, redraw] = useState(0);
  const blockKey = block ? block.dsp + ':' + block.id : '';
  useEffect(() => { held.current.clear(); redraw(value => value + 1); }, [blockKey]);
  if (!block) return null;
  const a = state.assign;
  if (!a) return <div className="tabview"><div className="empty">Reading what HX Edit keeps for this block…</div></div>;
  const names = (state.snapshots || []).slice(0, 8), count = Math.max(1, names.length);
  const keyOf = (snapshot, key) => block.dsp + ':' + block.id + ':' + snapshot + ':' + key;
  const change = (snapshot, key, value) => {
    held.current.set(keyOf(snapshot, key), value);
    ask('snapValue', {dsp: block.dsp, id: block.id, snapshot, key, value});
    redraw(value => value + 1);
  };
  const recorded = (snapshot, key, tree) => {
    if (snapshot === state.snapshot) { held.current.delete(keyOf(snapshot, key)); return tree; }
    const mine = held.current.get(keyOf(snapshot, key));
    if (mine === undefined) return tree;
    const same = typeof mine === 'number' && typeof tree === 'number' ? Math.abs(mine - tree) < 1e-4 : mine === tree;
    if (same) { held.current.delete(keyOf(snapshot, key)); return tree; }
    return mine;
  };
  const movedBy = p => (a.controls[p.id] || {}).controller === 19;
  const changing = params.filter(movedBy), fixed = params.filter(p => !movedBy(p));
  return (
    <div className="tabview">
      <div className="sgrid" style={{gridTemplateColumns: `130px repeat(${count}, minmax(0, 1fr))`}}>
        <div className="hd">This block</div>
        {Array.from({length: count}, (_, snapshot) => (
          <div key={snapshot} className={'hd pickable' + (snapshot === state.snapshot ? ' cur' : '')}
            title={snapshot !== state.snapshot ? 'Switch to ' + (names[snapshot] || 'snapshot ' + (snapshot + 1)) : undefined}
            onClick={snapshot !== state.snapshot ? () => ask('snapshot', snapshot) : undefined}>
            <span>Snapshot {snapshot + 1}</span><b>{names[snapshot] || ''}</b>
          </div>
        ))}
        <div className="name">On / off</div>
        {Array.from({length: count}, (_, snapshot) => {
          const tree = a.snapshots[snapshot] && a.snapshots[snapshot].on;
          const on = snapshot === state.snapshot ? (recorded(snapshot, '@enabled', tree), block.enabled) : recorded(snapshot, '@enabled', tree);
          const bypass = !!((catalog.models || {})[block.model] || {}).bypass;
          return (
            <div key={snapshot} className={snapshot === state.snapshot ? 'cur' : ''}>
              {typeof on === 'boolean' && bypass ? (
                <button className={'dotb' + (on ? ' on' : '')} title={(on ? 'On' : 'Off') + ' in ' + (names[snapshot] || 'snapshot ' + (snapshot + 1)) + ': click to turn it ' + (on ? 'off' : 'on')}
                  onClick={() => change(snapshot, '@enabled', !on)} />
              ) : on === undefined ? '—' : on === true ? 'on' : on === false ? 'off' : treeText(on)}
            </div>
          );
        })}
        {fixed.flatMap(p => {
          const c = a.controls[p.id] || {};
          return [
            <div key={p.id + ':name'} className="name fixed">{p.name}</div>,
            <div key={p.id + ':line'} className="fixedline" style={{gridColumn: `2 / span ${count}`}}>
              <span className="same">{shown(catalog, p, (state.values || {})[p.id])} in every snapshot</span>
              {assigned(c) ? <span className="same">· {controllerName(c.controller)} moves it</span>
                : <button className="cellb" title={'Gives ' + p.name + ' its own value in each snapshot (sets its controller to Snapshots)'}
                  onClick={() => ask('assign', {dsp: block.dsp, id: block.id, field: 'controller', key: p.id, value: 19})}>Let snapshots change it</button>}
            </div>,
          ];
        })}
        {changing.flatMap(p => {
          const namesOf = positions(catalog, p), low = typeof p.min === 'number' ? p.min : 0;
          const row = [<div key={p.id + ':name'} className="name moved">{p.name}</div>];
          for (let snapshot = 0; snapshot < count; snapshot++) {
            const tree = a.snapshots[snapshot] && a.snapshots[snapshot].values[p.id];
            const value = snapshot === state.snapshot ? (recorded(snapshot, p.id, tree), (state.values || {})[p.id]) : recorded(snapshot, p.id, tree);
            let cell;
            if (typeof value === 'boolean') {
              cell = <button className="cellb" onClick={() => change(snapshot, p.id, !value)}>{shown(catalog, p, value)}</button>;
            } else if (typeof value === 'number' && namesOf) {
              cell = (
                <select className="pick" value={Math.round(value)} onChange={event => change(snapshot, p.id, Number(event.target.value))}>
                  {namesOf.map((name, index) => <option key={index} value={low + index}>{name}</option>)}
                </select>
              );
            } else if (typeof value === 'number') {
              cell = <SnapSlider p={p} value={value} catalog={catalog} onCommit={next => change(snapshot, p.id, next)} />;
            } else cell = value === undefined ? '—' : typeof value === 'number' || typeof value === 'boolean' ? shown(catalog, p, value) : treeText(value);
            row.push(<div key={snapshot} className={'num' + (snapshot === state.snapshot ? ' cur' : '')}>{cell}</div>);
          }
          return row;
        })}
      </div>
      <p className="tabnote">{changing.length
        ? 'Change a value in any snapshot without leaving the one that is on: that snapshot comes on for a moment while HX Edit takes it. Greyed controls are the same in every snapshot.'
        : 'No control of this block changes per snapshot yet: “Let snapshots change it” gives one its own value in each snapshot.'}</p>
    </div>
  );
}

function SnapSlider({p, value, catalog, onCommit}) {
  const [text, setText] = useState(shown(catalog, p, value));
  useEffect(() => setText(shown(catalog, p, value)), [catalog, p, value]);
  return (
    <>
      <input type="range" className="range" min="0" max="1" step="0.005" value={turn(p, value)}
        onInput={event => setText(shown(catalog, p, ownValueAt(p, Number(event.target.value))))}
        onChange={event => onCommit(ownValueAt(p, Number(event.target.value)))} />
      <span>{text}</span>
    </>
  );
}
