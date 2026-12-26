import { useState } from 'react';
import FallbackImage from '../../../shared/components/FallbackImage.jsx';
import DemoTonePanel from '../../../shared/components/DemoTonePanel.jsx';
import { useOptionalWorkbench } from '../../WorkbenchContext.jsx';

const boot = typeof window !== 'undefined' ? (window.__HX_BOOT__ || {}) : {};

function ReplaceRow({replace, send}) {
  const [slot, setSlot] = useState(String(replace[replace.length - 1][0]));
  return (
    <div className="row2">
      <select value={slot} onChange={event => setSlot(event.target.value)}>
        {replace.map(([number, name]) => <option key={number} value={String(number)}>User IR {number} · {name}</option>)}
      </select>
      <button className="btn sm" title="Deletes the profile in that slot and auditions this one there"
        onClick={() => send('tray', {do: 'replace', slot: Number(slot)})}>Replace</button>
    </div>
  );
}

function ProfilePick({tone, send}) {
  if (!tone || tone.profiles.length <= 1) return null;
  return (
    <label className="profile">Profile
      <select value={tone.profile === null || tone.profile === undefined ? '' : String(tone.profiles[tone.profile] ? tone.profiles[tone.profile].id : '')}
        onChange={event => { if (event.target.value) send('tray', {do: 'profile', id: Number(event.target.value)}); }}>
        {tone.profile === null || tone.profile === undefined ? <option value="">Choose a profile…</option> : null}
        {tone.profiles.map(profile => <option key={profile.id} value={String(profile.id)}>{profile.name}</option>)}
      </select>
    </label>
  );
}

function ToneItem({item}) {
  const getting = item.state === 'getting', failed = item.state === 'failed';
  return (
    <div className={'ti' + (failed ? ' hot' : '')}>
      <FallbackImage urls={item.iconUrls} small loading="lazy" alt="" />
      <b>{item.name}</b><small>{item.sub}</small>
      <div className="act">
        {getting ? <><span className="wait">Getting ready</span><u><i /></u></> : null}
        {failed ? <span className="bad">{item.tag}</span> : null}
        {item.state === 'floor' ? <span className="ok">{item.tag}</span> : null}
      </div>
    </div>
  );
}

function Tray({tray, send, onOpenLibrary}) {
  const tone = tray.tone, playing = tray.playing;
  return (
    <aside className="tray">
      <div><b style={{fontSize: 16, fontWeight: 600}}>From TONE3000</b>
        <div className="note2">Click a tone on the site to hear it. Nothing changes for good until you say so.</div></div>
      <div className="list">
        <div className="plays">
          <h5>Plays on</h5>
          {tray.noChoiceNote ? <div className="note2">{tray.noChoiceNote}</div> : null}
          {tray.ask ? <div className="askline">Which block should play it? Click one.</div> : null}
          {tray.choices.length ? (
            <div className={'tiles' + (tray.ask ? ' asking' : '')}>
              {tray.choices.map(choice => (
                <button key={choice.dsp + ':' + choice.id} className={(choice.on ? 'on' : '') + (choice.enabled ? '' : ' off') + (choice.pedal ? ' pedal' : '')}
                  title={choice.title} disabled={choice.pedal || choice.on}
                  onClick={() => send('tray', {do: 'target', dsp: choice.dsp, id: choice.id})}>
                  <FallbackImage urls={choice.pictures} small alt="" />
                  {choice.name}<small>{choice.pedal ? 'NAM Pedal block' : choice.path}</small>
                </button>
              ))}
            </div>
          ) : null}
          {tray.target && tray.choices.length > 1 ? <div className="note2">Picked the wrong one? Click the other block: the preview moves there and this block gets its own capture back.</div> : null}
        </div>
        {playing ? (
          <div className="np">
            <div className="row">
              <FallbackImage urls={playing.iconUrls} small loading="lazy" alt="" />
              <div>
                <b>{playing.name}</b>
                <small><span className="eq">{[5, 10, 7].map(height => <i key={height} style={{height}} />)}</span>
                  Playing on <em>{playing.where}</em>. Nothing is saved.{playing.kept ? ' It is in your library.' : ''}</small>
              </div>
            </div>
            <ProfilePick tone={tone} send={send} />
            <div className="acts">
              <button className="btn" title="End the preview: the block plays its own capture again" onClick={() => send('tray', {do: 'end', trial: tray.trial})}>Stop</button>
              <button className="btn pri" style={{'--c': '176 112 224'}} disabled={!tray.freeSlots.length}
                title={tray.freeSlots.length ? 'Load it into slot ' + tray.freeFirst + ' (the lowest free one) and keep it on this block. The preset is not saved.' : 'No free slot on the Floor: free one in the NAM library first.'}
                onClick={() => send('tray', {do: 'save', trial: tray.trial, slot: tray.freeFirst})}>
                {tray.freeSlots.length ? 'Load on Floor · slot ' + tray.freeFirst : 'Load on Floor'}</button>
              {!playing.kept ? <button className="btn wide" title="Add it to your library on this PC. Nothing changes on the Floor." onClick={() => send('tray', {do: 'keep', trial: tray.trial})}>Keep on this PC</button> : null}
            </div>
          </div>
        ) : tone && tone.profiles.length > 1 ? (
          <div className="np">
            <div className="row"><FallbackImage urls={[]} small alt="" /><div><b>{tone.title}</b><small>Pick a profile to hear it.</small></div></div>
            <ProfilePick tone={tone} send={send} />
          </div>
        ) : null}
        {tray.said ? <div className={'said' + (tray.busy ? ' busy' : '')}><span>{tray.said}</span></div> : null}
        {tray.replace.length ? <ReplaceRow replace={tray.replace} send={send} /> : null}
        {(tray.canRetry || tray.offerPreview || tray.offerPage) ? (
          <div className="row2">
            {tray.canRetry ? <button className="btn sm" onClick={() => send('tray', {do: 'retry'})}>Try again</button> : null}
            {tray.offerPreview ? <button className="btn sm" title="Hear the tone picked on the block again" onClick={() => send('tray', {do: 'preview'})}>Preview</button> : null}
            {tray.offerPage ? <button className="link" title="Open this tone's page on TONE3000" onClick={() => send('tray', {do: 'source'})}>View on TONE3000</button> : null}
          </div>
        ) : null}
        {tray.groups.map(group => (
          <div key={group.title} style={{display: 'contents'}}>
            <h5>{group.title}</h5>
            {group.items.map((item, index) => <ToneItem key={item.name + ':' + index} item={item} />)}
          </div>
        ))}
        {tray.emptyText ? <span className="note2">{tray.emptyText}</span> : null}
        {tray.text ? <span className="note2">{tray.text}</span> : null}
      </div>
      <div className="bar">Free slots on the Floor <b className="num">{tray.floorFree}</b><span className="sp" />
        <button className="btn sm" onClick={() => onOpenLibrary && onOpenLibrary()}>Open the library</button></div>
    </aside>
  );
}

export default function Tone3000View({tone, ask, demo, onOpenLibrary, tray, actions} = {}) {
  const context = useOptionalWorkbench();
  const status = tone || (context && context.tone) || {};
  const send = ask || (context && context.ask);
  const ui = context && context.ui;
  const act = actions || (context && context.actions) || {};
  const isDemo = demo !== undefined ? demo : boot.demo;
  const main = (
    <div className="tonev" style={{maxWidth: 760, margin: '8px auto', padding: '8px 24px 24px',
      display: 'grid', gap: 14, alignContent: 'start'}}>
      <h2>TONE3000</h2>
      <p>TONE3000 opens in your browser. Sign in there, choose an A2 tone and the first compatible model is
        downloaded into your NAM library. Then open Library to put that capture on the Floor.</p>
      {status.running ? (
        <>
          <div className="waiting">
            {ui && ui.toneOpenError ? (
              <div className="notopen">
                <b>TONE3000 did not open.</b>
                <span>{ui.toneOpenError}</span>
                <button className="btn" onClick={() => act.toneRetry && act.toneRetry()}>Try again</button>
              </div>
            ) : status.text || 'Waiting for your choice on TONE3000…'}
          </div>
          <button className="btn" onClick={() => send('tone', {do: 'cancel'})}>Cancel</button>
        </>
      ) : (
        <button className="btn pri" onClick={() => send('tone', {do: 'choose'})}>Browse TONE3000…</button>
      )}
      {status.error ? <p className="note2">{status.error}</p> : null}
      {!status.running && !status.done ? (
        <p className="note2">A saved Publishable Key is needed. Use Workbench → TONE3000 Publishable Key… to add or replace it.</p>
      ) : null}
      {status.done && status.identity ? (
        <p className="note2">Added to the NAM library: {status.model_name || status.tone_name || status.identity}
          {status.model_id ? ' · model ' + status.model_id : ''}</p>
      ) : null}
      {status.done && status.identity && onOpenLibrary ? (
        <button className="btn" onClick={onOpenLibrary}>Open the NAM library</button>
      ) : null}
      {isDemo ? <DemoTonePanel ask={send} /> : null}
    </div>
  );
  if (!tray) return main;
  return (
    <div className="t3v">
      <div className="t3web">{main}</div>
      <Tray tray={tray} send={send} onOpenLibrary={onOpenLibrary} />
    </div>
  );
}
