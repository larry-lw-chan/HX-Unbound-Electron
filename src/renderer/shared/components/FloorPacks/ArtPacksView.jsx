import { useEffect, useRef, useState } from 'react';
import { packsView } from '../../../floor_packs/packs-view.js';

function Status({tone, text, small, warn}) {
  return (
    <span className={'ap-st ' + (tone || 'none')}>
      <span>{text}</span>
      {small || warn ? (
        <small>{small || ''}{warn ? <span className="ap-warn">{warn}</span> : null}</small>
      ) : null}
    </span>
  );
}

// The Art packs tab, rendered from the framework-free packsView() model. The pure modules under
// floor_packs/ remain the single source of wording; this component only holds this tab's local
// confirmations and forwards each action's ask.
export default function ArtPacksView({send, state, buttonClass = ''}) {
  const [local, setLocal] = useState({confirm: false, applyAsk: false, sheet: false, changed: false, choice: null});
  const previous = useRef(null);

  useEffect(() => { send('refresh'); }, [send]);
  useEffect(() => {
    const old = previous.current;
    previous.current = state;
    setLocal(current => ({
      ...current,
      changed: current.changed || !!(state && old && state.choice !== old.choice),
      choice: state && state.choice === current.choice ? null : current.choice,
    }));
  }, [state]);

  const act = action => {
    if (!action) return;
    if (action.do === 'confirm') { setLocal(l => ({...l, confirm: true, applyAsk: false})); return; }
    if (action.do === 'applyAsk') { setLocal(l => ({...l, applyAsk: true, confirm: false})); return; }
    if (action.do === 'cancel') { setLocal(l => ({...l, confirm: false, applyAsk: false})); return; }
    if (action.do === 'apply') { setLocal(l => ({...l, applyAsk: false})); send('apply'); return; }
    if (action.do === 'sheet') { setLocal(l => ({...l, sheet: !l.sheet})); return; }
    if (action.do === 'send') { setLocal(l => ({...l, confirm: false})); send('send'); return; }
    if (action.do === 'use') {
      setLocal(l => ({...l, changed: true, choice: action.choice}));
      send('use', {choice: action.choice});
      return;
    }
    if (action.do === 'artGet') { send('artGet', {variant: action.variant}); return; }
    send(action.do);
  };

  const btn = (action, primary) => {
    const cls = buttonClass
      ? buttonClass + (primary ? ' pri' : '')
      : 'ap-btn' + (primary ? ' ap-pri' : '') + (action.ghost || primary === false ? ' ap-ghost' : '');
    return (
      <button key={(action.do || '') + (action.label || '')} className={cls} disabled={!!action.disabled}
        style={buttonClass && primary ? {'--c': '176 112 224'} : undefined}
        onClick={() => act(action)}>{action.label}</button>
    );
  };

  const v = packsView(state || null, local);
  const card = v.card;
  const groups = [];
  let group = null;
  for (const row of v.rows) {
    if (row.group && row.group !== group) { group = row.group; groups.push({group}); }
    groups.push({row});
  }

  return (
    <div className="apk">
      <div className={'ap-card' + (card.calm ? ' calm' : '')}>
        <h3>{card.title}</h3>
        {card.line ? <p>{card.line}</p> : null}
        {card.line2 ? <p>{card.line2}</p> : null}
        {card.restart ? (
          <div className="ap-note ap-restart">
            {card.restart.text}
            <button className="ap-link" onClick={() => act(card.restart.link)}>{card.restart.link.label}</button>
          </div>
        ) : null}
        {card.note ? <div className="ap-note">{card.note}</div> : null}
        {card.primary || card.quiet ? (
          <div className="ap-act">
            {card.confirm ? (
              <div className="ap-pair">{btn(card.quiet, false)}{btn(card.primary, true)}</div>
            ) : (
              <>
                {card.primary ? btn(card.primary, true) : null}
                {card.primary && card.primary.sub ? <small>{card.primary.sub}</small> : null}
                {card.quiet ? btn({...card.quiet, ghost: true}, false) : null}
              </>
            )}
          </div>
        ) : null}
      </div>

      <div className="ap-choice">
        <div className="ap-seg" role="radiogroup">
          {v.choice.options.map(option => (
            <button key={option.id} className={option.on ? 'on' : ''} role="radio"
              aria-checked={String(option.on)} onClick={() => { if (!option.on) act({do: 'use', choice: option.id}); }}>
              {option.label}
            </button>
          ))}
        </div>
        <span>Show gear as</span>
        <span className="ap-hint">{v.choice.hint}</span>
      </div>

      {v.rows.length ? (
        <div className="ap-table">
          <div className="ap-row head">
            <div>Pack</div>
            <div>On this PC</div>
            <div>On your Floor{v.floorHead ? <small>{v.floorHead}</small> : null}</div>
          </div>
          {groups.map((entry, index) => entry.group ? (
            <div key={'group:' + index} className="ap-grp">{entry.group}</div>
          ) : (() => {
            const r = entry.row;
            return (
              <div key={r.id} className="ap-row">
                <div className="ap-pack">
                  <span className={'ap-th ' + r.thumb}>
                    {r.thumb !== 'ap-scn' ? <><i /><i /><i /></> : null}
                  </span>
                  <span>
                    <b>{r.title}</b>
                    {r.tag ? <span className="ap-tag">{r.tag}</span> : null}
                    <small>{r.blurb}</small>
                  </span>
                </div>
                <div>
                  <span className="ap-cell-head">On this PC</span>
                  <Status tone={r.pc.tone} text={r.pc.text} small={r.pc.small} />
                  {r.pc.bar !== undefined ? (
                    <span className="ap-bar"><i style={{width: Math.round(100 * r.pc.bar) + '%'}} /></span>
                  ) : null}
                  {r.pc.action ? <><span className="ap-sp" />{btn({...r.pc.action}, r.pc.action.ghost ? false : undefined)}</> : null}
                </div>
                <div>
                  <span className="ap-cell-head">On your Floor</span>
                  <Status tone={r.floor.tone} text={r.floor.text} small={r.floor.small} warn={r.floor.warn} />
                  {r.floor.note ? (
                    <small className="ap-quiet">
                      {r.floor.note}
                      {r.floor.link ? (
                        <button className="ap-link" disabled={!!r.floor.link.disabled}
                          onClick={() => act(r.floor.link)}>{r.floor.link.label}</button>
                      ) : null}
                    </small>
                  ) : null}
                  {r.floor.action ? <><span className="ap-sp" />{btn({...r.floor.action}, r.floor.action.ghost ? false : undefined)}</> : null}
                </div>
              </div>
            );
          })())}
        </div>
      ) : null}

      <div className="ap-foot">
        <span>{v.foot}</span><span className="ap-sp" />
        <button className="ap-link" disabled={v.check.disabled} onClick={() => act(v.check)}>{v.check.label}</button>
        <button className="ap-link" onClick={() => act({do: 'sheet'})}>Floor connection…</button>
      </div>

      {v.sheet ? (
        <div className="ap-sheet">
          <h4>{v.sheet.title}<span className="ap-sp" />
            <button className="ap-link" onClick={() => act({do: 'sheet'})}>Close</button>
          </h4>
          <dl>
            {v.sheet.items.map(([key, words]) => <span key={key} style={{display: 'contents'}}><dt>{key}</dt><dd>{words}</dd></span>)}
          </dl>
        </div>
      ) : null}
    </div>
  );
}
