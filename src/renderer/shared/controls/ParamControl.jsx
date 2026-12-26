import { positions } from './format.js';
import { useParamDrag } from './useParamDrag.js';

const ARC = 'M18.2 81.8 A45 45 0 1 1 81.8 81.8';

// A reusable HX Edit control. It renders the switch / dial / list from the catalog and lets
// useParamDrag own the value while a drag is in flight. Focus uses the '.ctl' markup; the
// Workbench can pass variant="workbench" for its classic knob/switch classes.
export default function ParamControl({catalog, state, ask, param: p, block, slotLabel, variant = 'focus'}) {
  const drag = useParamDrag({catalog, state, ask, param: p, block, slotLabel});
  if (!p || !block) return null;
  const value = drag.value;
  const t = Math.min(1, Math.max(0, drag.position || 0));
  const names = drag.synced ? drag.notes : p.kind === 'steps' ? positions(catalog, p) : null;
  const n = names ? names.length : 0;
  const up = value === true || (typeof value === 'number' && value === p.max);
  const isWorkbench = variant === 'workbench';
  const wrapClass = isWorkbench ? (p.kind === 'switch' ? 'sw' : 'knob') : 'ctl';
  const values = positions(catalog, p) || [];

  if (isWorkbench && p.kind !== 'switch' && !p.sync && values.length > 2) {
    // A long choice list is a select in the Workbench. It is a change of its own (no drag).
    return (
      <div className="knob listc" data-id={p.id}>
        <select aria-label={p.name} value={typeof value === 'number' ? Math.round(value) : ''}
          onChange={event => ask('set', {dsp: block.dsp, id: block.id, key: p.id, value: Number(event.target.value), phase: 'single'})}>
          {values.map((name, index) => (
            <option key={index} value={(typeof p.min === 'number' ? p.min : 0) + index}>{name}</option>
          ))}
        </select>
        <div className="nm">{p.name}</div>
      </div>
    );
  }

  return (
    <div className={wrapClass} data-id={p.id} ref={drag.ref}>
      {p.kind === 'switch' ? (
        <>
          <button className={'lever' + (!up ? ' down' : '')} role="switch" aria-checked={up} aria-label={p.name}>
            <span className="led" /><span className="nut" /><span className="bat" />
          </button>
          <div className="val">{drag.text}</div>
          <div className="nm">{p.name}</div>
        </>
      ) : (
        <>
          <div className="dial" role="slider" tabIndex={0} aria-label={p.name} aria-valuetext={drag.text}
            style={{'--a': `${-135 + 270 * t}deg`}}>
            <svg className="ring" viewBox="0 0 100 100">
              {n && n <= 12 ? (
                Array.from({length: n}, (_, index) => {
                  const a = (135 + 270 * index / (n - 1)) * Math.PI / 180;
                  return <circle key={index} className={'dot' + (Math.round(t * (n - 1)) === index ? ' on' : '')}
                    cx={50 + 45 * Math.cos(a)} cy={50 + 45 * Math.sin(a)} r="2.7" />;
                })
              ) : (
                <>
                  <path className="track" d={ARC} />
                  <path className="fill" d={ARC} pathLength="100"
                    strokeDasharray={`${Math.max(.01, t * 100)} 100`} />
                </>
              )}
            </svg>
            <span className="skirt" /><span className="cap" /><span className="hand" />
          </div>
          <div className="val">{drag.text}</div>
          <div className="nm">{p.name}</div>
          {p.sync ? <button className={'sync' + (drag.synced ? ' on' : '')} title="Follow the tempo">Sync</button> : null}
        </>
      )}
    </div>
  );
}
