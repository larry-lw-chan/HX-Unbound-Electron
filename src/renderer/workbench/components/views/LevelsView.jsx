import { useEffect, useState } from 'react';
import { useOptionalWorkbench } from '../../WorkbenchContext.jsx';

function Seg({options, value, onChange, disabled, title}) {
  return (
    <div className="seg2" title={title}>
      {options.map(option => (
        <button key={option.value} className={option.value === value ? 'on' : ''} disabled={disabled}
          onClick={() => onChange(option.value)}>{option.label}</button>
      ))}
    </div>
  );
}

function OffsetStepper({row, act}) {
  const [text, setText] = useState(row.offsetText);
  useEffect(() => setText(row.offsetText), [row.offsetText]);
  return (
    <span className={'stepper' + (row.offset ? ' set' : '')}
      title="Offset: louder or quieter than the target on purpose (a lead: +3). Remembered for the next scans of this preset; Undo does not change it.">
      <button disabled={row.offsetDisabled} onClick={() => act.levelOffsetStep && act.levelOffsetStep(row.key, -0.5)}>−</button>
      <input value={text} placeholder="0" maxLength={5} aria-label="Offset in dB" disabled={row.offsetDisabled}
        onChange={event => setText(event.target.value)}
        onBlur={() => {
          const value = parseFloat(String(text).replace(',', '.').replace('−', '-'));
          if (act.levelOffset) act.levelOffset(row.key, Number.isFinite(value) ? value : 0);
        }}
        onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
      <button disabled={row.offsetDisabled} onClick={() => act.levelOffsetStep && act.levelOffsetStep(row.key, 0.5)}>+</button>
    </span>
  );
}

export default function LevelsView({data, actions} = {}) {
  const context = useOptionalWorkbench();
  const model = data || (context && context.ui.levelsView);
  const act = actions || (context && context.actions) || {};
  const [custom, setCustom] = useState(model ? String(model.custom ?? '') : '');
  const [from, setFrom] = useState(model ? String(model.rangeFrom ?? '') : '');
  const [to, setTo] = useState(model ? String(model.rangeTo ?? '') : '');
  useEffect(() => { if (model) setCustom(String(model.custom ?? '')); }, [model && model.custom]);
  useEffect(() => { if (model) setFrom(String(model.rangeFrom ?? '')); }, [model && model.rangeFrom]);
  useEffect(() => { if (model) setTo(String(model.rangeTo ?? '')); }, [model && model.rangeTo]);
  if (!model) return null;
  const half = !model.full;
  if (model.waiting) return <div className={'lvl' + (half ? ' half' : '')}><div className="waiting">{model.waiting}</div></div>;
  const currentScope = model.scope;
  const scopeOptions = [{value: 'current', label: 'This preset'}, {value: 'range', label: 'A range'}];
  const snapshotOptions = [{value: 'all', label: 'All in use'}, {value: '4', label: '1 to 4'}, {value: '1', label: '1 only'}];
  const metricOptions = [{value: 'lufs', label: 'LUFS · how loud it sounds'}, {value: 'peak', label: 'Peak'}];
  return (
    <div className={'lvl' + (half ? ' half' : '')}>
      {!half ? (
      <aside className="ls">
        <div className="sg">
          <h5>Presets to scan</h5>
          <Seg options={scopeOptions} value={currentScope} disabled={model.running}
            onChange={value => act.levelScope && act.levelScope(value)} />
          <div className="line" hidden={model.rangeHidden}>
            <input className="numbox" value={from} disabled={model.running} onChange={event => setFrom(event.target.value)}
              onBlur={() => act.levelRange && act.levelRange('from', from)}
              onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
            <span className="note2">to</span>
            <input className="numbox" value={to} disabled={model.running} onChange={event => setTo(event.target.value)}
              onBlur={() => act.levelRange && act.levelRange('to', to)}
              onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
            <span className="note2">{model.setlistLabel}</span>
          </div>
        </div>
        <div className="sg">
          <h5>Snapshots</h5>
          <Seg options={snapshotOptions} value={model.snapshots} disabled={model.running}
            title="All: every snapshot of each preset, so nothing is missed. 1 to 4: if you only use the first four. 1 only: presets that do not use snapshots."
            onChange={value => act.levelPref && act.levelPref('snapshots', value)} />
        </div>
        <div className="sg">
          <h5>What plays through them</h5>
          <select className="lvpick" disabled={model.running} value={model.signal}
            onChange={event => act.levelPref && act.levelPref('signal', event.target.value)}>
            {!model.guitars.length ? <option value="" disabled>No guitar recorded yet</option> : null}
            {model.guitars.map(guitar => <option key={guitar.id} value={guitar.id}>{guitar.name}</option>)}
            <option value="nam" disabled={!model.namAvailable}>{model.namAvailable ? 'NAM input file' : 'NAM input file (not found)'}</option>
          </select>
          <div className="line">
            <button className={'btn' + (model.recordPrimary ? ' pri' : '')} hidden={model.recordHidden}
              disabled={model.recordDisabled} onClick={() => act.levelRecordCurrent && act.levelRecordCurrent()}>{model.recordLabel}</button>
            <button className="btn" hidden={!model.removeVisible} disabled={model.removeDisabled}
              onClick={() => act.levelRemoveGuitar && act.levelRemoveGuitar()}>Delete</button>
          </div>
        </div>
        <div className="sg">
          <h5>Bring them to</h5>
          <div className="line">
            <select className="lvpick" disabled={model.running} value={model.targetValue}
              onChange={event => act.levelPref && act.levelPref('target', event.target.value)}>
              {model.targetOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
            <input className="numbox" placeholder="−14" disabled={model.running} hidden={!model.customVisible}
              value={custom} onChange={event => setCustom(event.target.value)}
              onBlur={() => act.levelCustom && act.levelCustom(custom)}
              onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
          </div>
          <Seg options={metricOptions} value={model.metric} disabled={model.running}
            title="LUFS: how loud it sounds (recommended). Peak: its highest point, which jumps around more."
            onChange={value => act.levelPref && act.levelPref('metric', value)} />
        </div>
        <span className="note2">Silent while it measures: the Floor plays to USB only. Nothing changes until you Apply, and Apply only moves each output block’s Level. Cancel, or closing Levels, puts the presets back.</span>
      </aside>
      ) : null}
      <div className="lm">
        <div className="lmhead">
          <button className={'btn' + (model.groups.length ? '' : ' pri')} disabled={model.scanDisabled} title={model.scanTitle}
            onClick={() => act.levelScan && act.levelScan()}>{model.scanLabel}</button>
          {model.cancelVisible ? (
            <button className="btn" title="Stop after the current snapshot; the presets are put back as they were"
              onClick={() => act.levelCancel && act.levelCancel()}>Cancel</button>
          ) : null}
          {half ? (
            <>
              <span className="note2">Bring to</span>
              <select className="lvpick" disabled={model.running} value={model.targetValue}
                onChange={event => act.levelPref && act.levelPref('target', event.target.value)}>
                {model.targetOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
              <input className="numbox" placeholder="−14" disabled={model.running} hidden={!model.customVisible}
                value={custom} onChange={event => setCustom(event.target.value)}
                onBlur={() => act.levelCustom && act.levelCustom(custom)}
                onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
              <Seg options={metricOptions} value={model.metric} disabled={model.running}
                title="LUFS: how loud it sounds (recommended). Peak: its highest point, which jumps around more."
                onChange={value => act.levelPref && act.levelPref('metric', value)} />
            </>
          ) : null}
          <span className="lvprog">
            <span className={model.progress.hint ? 'note2' : ''}>{model.progress.text}</span>
            {model.progress.fraction !== null && model.progress.fraction !== undefined ? (
              <u><i style={{width: model.progress.fraction + '%'}} /></u>
            ) : null}
          </span>
        </div>
        <div className="lax">
          <span>{model.axis.title}</span>
          <div className="tr">
            {model.axis.ticks.map((tick, index) => (
              <span key={index} className={(tick.target ? 'tgt ' : '') + 'num'} style={{left: tick.left + '%'}}>{tick.text}</span>
            ))}
          </div>
          <span style={{textAlign: 'right'}}>Measured</span>
          <span>Change → output Level</span>
          {!half ? <span>Offset</span> : null}
        </div>
        <div className="rows2">
          {model.groups.map(group => (
            <div key={group.number} style={{display: 'contents'}}>
              <div className={'lpre' + (group.skipped ? ' skipped' : '')}>
                <b><i className="num">{group.numText}</i>{group.name}{group.current ? <span className="tag">loaded</span> : null}</b>
                <div className="tr" style={group.lastLeveledText ? {display: 'flex', alignItems: 'center'} : undefined}>
                  {group.lastLeveledText ? <em>{group.lastLeveledText}</em> : null}
                </div>
                <span />
                <em>{group.snapshotCount} snapshot{group.snapshotCount === 1 ? '' : 's'}</em>
                {!half ? <span>{group.canSkip ? (
                  <button className="linkish" disabled={model.running}
                    onClick={() => act.levelSkip && act.levelSkip(group.number)}>{group.skipLabel}</button>
                ) : null}</span> : null}
              </div>
              {group.rows.map(row => (
                <div key={row.key} className={'lrow ' + row.kind + (row.off ? ' off' : '')}>
                  <span title={row.labelTitle || undefined}>{row.labelMain}{row.labelSmall ? <small>{row.labelSmall}</small> : null}</span>
                  <div className="tr" title={row.trackTitle || undefined}>
                    {[0, 25, 50, 75, 100].map(left => <i key={left} className="gl" style={{left: left + '%'}} />)}
                    {model.axis.targetLeft !== null ? <i className="tl" style={{left: model.axis.targetLeft + '%'}} /> : null}
                    {row.bar ? <i className="bar3" style={{left: row.bar.left + '%', width: row.bar.width + '%'}} /> : null}
                    {row.nowLeft !== null ? <i className="d0" style={{left: row.nowLeft + '%'}} /> : null}
                    {row.afterLeft !== null ? <i className="d1" style={{left: row.afterLeft + '%'}} /> : null}
                  </div>
                  <span className="m num">{row.measured}</span>
                  <span className="ch num" title={row.changeTitle || undefined}>{row.changeText}{row.changeSmall ? <small>{row.changeSmall}</small> : null}</span>
                  {!half ? <span><OffsetStepper row={row} act={act} /></span> : null}
                </div>
              ))}
              {group.notScanned ? <span className="note2">{group.notScanned}</span> : null}
            </div>
          ))}
          {model.empty ? (
            <div className="lvempty">
              <b>{model.emptyTitle}</b><span className="lvwhat">{model.levelsWhat}</span>{model.emptyText}
            </div>
          ) : null}
        </div>
        <div className="bar">
          <span className="note2" style={{maxWidth: 520}}>{model.message}</span>
          <span style={{flex: 1}} />
          <div className="legend">
            <span><i style={{background: '#3fb8ff'}} />too quiet</span>
            <span><i style={{background: '#f0a030'}} />too loud</span>
            <span><i style={{background: 'none', border: '2px solid #eceef2', width: 7, height: 7}} />after Apply</span>
          </div>
          <button className="btn" disabled={model.undoDisabled}
            onClick={() => act.levelUndo && act.levelUndo()}>{model.undoLabel}</button>
          <button className="btn pri" disabled={model.applyDisabled} title={model.applyTitle}
            onClick={() => act.levelApply && act.levelApply()}>{model.applyLabel}</button>
        </div>
      </div>
    </div>
  );
}
