import { ownValueAt, shown } from '../../../shared/controls/format.js';

const CONTROLLERS = {0: 'None', 1: 'EXP Pedal 1', 2: 'EXP Pedal 2', 3: 'EXP Pedal 3', 4: 'Variax Volume', 5: 'Variax Tone',
  ...Object.fromEntries([1, 2, 3, 4, 5, 7, 8, 9, 10, 11].map(n => [n + 5, 'Footswitch ' + n])), 18: 'MIDI CC', 19: 'Snapshots'};
const CONTROLLER_CHOICES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 14, 15, 16, 18, 19];
const assigned = c => c.controller !== undefined && c.controller !== 0;
function treeText(value) {
  if (value && typeof value === 'object' && 'unsupportedType' in value) return '(kind ' + value.unsupportedType + ')';
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : value.toFixed(2);
  return value === undefined ? '' : String(value);
}
const controllerName = code => CONTROLLERS[code] || 'controller ' + treeText(code);

export default function BypassTab({block, params = [], catalog, state, ask}) {
  if (!block) return null;
  const a = state.assign;
  if (!a) return <div className="tabview"><div className="empty">Reading what HX Edit keeps for this block…</div></div>;
  const fs = a.footswitch || {};
  const assign = (field, value, key) => ask('assign', {dsp: block.dsp, id: block.id, field, value, ...(key ? {key} : {})});
  const has = fs.index !== undefined;
  const at = (p, n) => shown(catalog, p, ownValueAt(p, n));
  return (
    <div className="tabview">
      <div className="strip">
        <b>On and off</b>
        <select className="pick" value={has ? fs.index : ''} onChange={event => assign('fsIndex', Number(event.target.value))}>
          {!has ? <option value="" disabled>Choose a footswitch</option> : null}
          {Array.from({length: 12}, (_, index) => index + 1).map(number => <option key={number} value={number}>Footswitch {number}</option>)}
        </select>
        {has ? (
          <>
            <select className="pick" value={fs.color ?? 0} onChange={event => assign('fsColor', Number(event.target.value))}>
              {(catalog.ledColors || []).map((name, index) => <option key={index} value={index}>{name}</option>)}
            </select>
            <input className="pick" maxLength={16} defaultValue={fs.label || ''} placeholder="(label)"
              onBlur={event => assign('fsLabel', event.target.value.replace(/[^\x20-\x7e]/g, '').slice(0, 16))}
              onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
            <span className="seg">
              {[[false, 'Latching'], [true, 'Momentary']].map(([momentary, text]) => (
                <button key={text} className={!!fs.momentary === momentary ? 'on' : ''} onClick={() => assign('fsMomentary', momentary)}>{text}</button>
              ))}
            </span>
          </>
        ) : null}
        <select className="pick" title="MIDI In: the CC that turns this block on and off" value={fs.cc || 0}
          onChange={event => assign('fsCc', Number(event.target.value))}>
          <option value={0}>MIDI In: Off</option>
          {Array.from({length: 127}, (_, index) => index + 1).map(number => <option key={number} value={number}>MIDI In: CC{number}</option>)}
        </select>
      </div>
      <table className="assign">
        <thead><tr>{['Control', 'Now', 'Moved by', 'From', 'To', 'MIDI CC'].map(word => <th key={word}>{word}</th>)}</tr></thead>
        <tbody>
          {params.map(p => {
            const c = a.controls[p.id] || {}, now = (state.values || {})[p.id];
            return (
              <tr key={p.id}>
                <td className="name">{p.name}</td>
                <td className="now num">{shown(catalog, p, now)}</td>
                <td>
                  <select className="pick" value={c.controller ?? 0} onChange={event => assign('controller', Number(event.target.value), p.id)}>
                    {!CONTROLLERS[c.controller ?? 0] ? <option value="" disabled>{controllerName(c.controller)}</option> : null}
                    {CONTROLLER_CHOICES.map(code => <option key={code} value={code}>{code === 0 ? '—' : CONTROLLERS[code]}</option>)}
                  </select>
                </td>
                {['min', 'max'].map(field => {
                  const value = c[field];
                  return (
                    <td key={field} className="num">
                      {typeof value !== 'number' || c.controller === 19 || !assigned(c)
                        ? (typeof value === 'number' && assigned(c) ? at(p, value) : '')
                        : <RangeCell p={p} value={value} at={at} onCommit={next => assign(field, next, p.id)} />}
                    </td>
                  );
                })}
                <td className="num">
                  {c.controller === 18 ? (
                    <select className="pick" value={c.cc || 0} onChange={event => assign('cc', Number(event.target.value), p.id)}>
                      {Array.from({length: 128}, (_, index) => index).map(number => <option key={number} value={number}>CC{number}</option>)}
                    </select>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="tabnote">Changes go to HX Edit as its own Bypass/Controller Assign tab makes them, and like there they may not be undoable: change them back here.</p>
    </div>
  );
}

function RangeCell({p, value, at, onCommit}) {
  return (
    <>
      <input type="range" className="range" min="0" max="1" step="0.01" defaultValue={value}
        onChange={event => onCommit(Number(event.target.value))} />
      <span>{at(p, value)}</span>
    </>
  );
}
