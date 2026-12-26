import { Component, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import FallbackImage from '../../../shared/components/FallbackImage.jsx';
import { useOptionalWorkbench } from '../../WorkbenchContext.jsx';
import {
  workbenchFreeRanges, workbenchLoadedUse, workbenchSlotCount, workbenchSlotRows,
  workbenchSlotUsers, workbenchUnusedVersions, workbenchVersionPlace,
} from '../../logic/index.js';

const SEARCH = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/></svg>';
const TICK = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6.5l2.6 2.6L10 3.4"/></svg>';

const VERSION_INFO = {
  original: {name: 'Original', detail: 'The capture as it is. Plays in a NAM A2 Lite block.'},
  pedal: {name: 'Pedal', detail: 'A small model of the capture. Plays in a NAM Pedal block (pedal firmware).'},
  light16: {name: 'Light', detail: 'The same NAM model with 16 of its 23 layers. Plays in a NAM Lite 16 block, which needs a Floor firmware that skips the unused layers.'},
  light14: {name: 'Lighter', detail: 'The same NAM model with 14 of its 23 layers. Plays in a NAM Lite 14 block, which needs a Floor firmware with that block.'},
};
const DOWNLOAD = 'about 300 MB';

const dateOf = when => {
  const d = new Date(when + 'T12:00:00');
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, {day: 'numeric', month: 'short'});
};
const onFloor = row => (row.irSlots || []).length > 0;
const fromWords = row => {
  const source = String(row.source || '');
  if (/^https:\/\/(www\.)?tone3000\.com\//.test(source)) return 'tone3000';
  return source === 'file' ? 'file' : source ? 'other' : '';
};
const number3 = n => String(n).padStart(3, '0');
const unitShare = units => Math.round(units / 75 * 100);

function pictureUrls(library, catalog, icon) {
  if (!icon) return [];
  if (library && library.pictures && library.pictures[icon]) return [library.pictures[icon]];
  return ((catalog && catalog.captures && catalog.captures.pictures) || [])
    .map(url => url.replace('{icon}', encodeURIComponent(icon)));
}

function Dialog({children, onClose, className = ''}) {
  useEffect(() => {
    const key = event => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, [onClose]);
  return createPortal(
    <div className="modal" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className={className}>{children}</div>
    </div>,
    document.body,
  );
}

function ClearRowsDialog({rows, onClose, onClear}) {
  const one = rows.length === 1;
  const users = [...new Map(rows.flatMap(row => row.users || []).map(user => [user.setlist + ':' + user.preset, user])).values()];
  const inLib = rows.filter(row => row.libRow || row.kind === 'capture' && row.inLibrary).length;
  const named = rows.map(row => row.name || 'Slot ' + row.slot);
  return (
    <Dialog onClose={onClose} className="ask3">
      <h4>{one ? 'Clear slot ' + rows[0].slot + ' on the Floor?' : 'Clear ' + rows.length + ' slots on the Floor?'}</h4>
      <p>
        {named.slice(0, 6).map((name, index) => (
          <span key={index}>{index ? ', ' : ''}<b>{name}</b></span>
        ))}
        {named.length > 6 ? ' and ' + (named.length - 6) + ' more' : ''}
        {(one ? ' is' : ' are') + ' taken off the Floor. '}
        {inLib === rows.length
          ? (one ? 'It stays' : 'They stay') + ' in your library on this PC.'
          : inLib ? 'The captures stay in your library on this PC; HX Edit Unbound keeps no copy of the plain IRs.'
            : 'HX Edit Unbound keeps no copy of ' + (one ? 'it' : 'them') + ' on this PC.'}
      </p>
      {users.length ? (
        <>
          <ul>
            {users.slice(0, 40).map(user => (
              <li key={user.setlist + ':' + user.preset}><i /><b>{number3(user.preset)} {user.name}
                {user.setlist !== null ? ' (' + user.setlist + ')' : ''}</b><span>uses {one ? 'this slot' : 'one of them'}</span></li>
            ))}
          </ul>
          <p>{users.length === 1 ? 'That preset plays' : 'Those ' + users.length + ' presets play'} nothing through that block until {one ? 'slot ' + rows[0].slot + ' is' : 'the slots are'} filled again.
            Undo does not bring a cleared slot back: you would put {inLib ? 'the capture on the Floor again from the library' : 'it on the Floor again'}.
            Only presets opened in this editor are known.</p>
        </>
      ) : <p>No preset opened in this editor uses {one ? 'it' : 'them'}; presets not opened here are not known. Undo does not bring a cleared slot back.</p>}
      <div className="btnrow">
        <button className="btn" onClick={onClose}>Keep {one ? 'it' : 'them'}</button>
        <span className="sp" />
        <button className="btn danger fill" onClick={onClear}>{one ? 'Clear slot ' + rows[0].slot : 'Clear ' + rows.length + ' slots'}</button>
      </div>
    </Dialog>
  );
}

function ClearUnusedDialog({rows, onClose, onClear}) {
  const one = rows.length === 1;
  return (
    <Dialog onClose={onClose} className="ask3">
      <h4>{one ? 'Clear the unused version in slot ' + rows[0].slot + '?' : 'Clear ' + rows.length + ' unused versions?'}</h4>
      <ul>
        {rows.map(row => (
          <li key={row.slot}><i /><b>Slot {row.slot}</b><span>{row.name || 'Capture'}
            {VERSION_INFO[row.version] && !String(row.name).includes('(' + VERSION_INFO[row.version].name + ')')
              ? ' · ' + VERSION_INFO[row.version].name : ''}</span></li>
        ))}
      </ul>
      <p>No preset opened in this editor uses {one ? 'it' : 'them'}; presets not opened here are not known.
        {one ? ' The version stays' : ' The versions stay'} in your library on this PC, so Put on block puts {one ? 'it' : 'one'} back.</p>
      <div className="btnrow">
        <button className="btn" onClick={onClose}>Keep {one ? 'it' : 'them'}</button>
        <span className="sp" />
        <button className="btn danger fill" onClick={onClear}>{one ? 'Clear slot ' + rows[0].slot : 'Clear ' + rows.length + ' slots'}</button>
      </div>
    </Dialog>
  );
}

function Replace128Dialog({name, onClose, onGo}) {
  return (
    <Dialog onClose={onClose} className="ask3">
      <h4>Slot 128 is in use. Replace it to preview?</h4>
      <p>Previews always play from slot 128. Right now it holds <b>{name}</b>. HX Edit Unbound has no record of putting it there.</p>
      <p>Replacing it takes it off the Floor for good. This is asked once for each thing found there, never for a preview of our own.</p>
      <div className="btnrow">
        <button className="btn" onClick={onClose}>Don’t preview</button>
        <span className="sp" />
        <button className="btn danger fill" onClick={onGo}>Replace it and preview</button>
      </div>
    </Dialog>
  );
}

function LighterDialog({row, fs, onClose, onOptimize, onRemoveTools, ask}) {
  const namLoad = Number.isFinite(fs.nam_load) ? fs.nam_load : 36;
  const pedalLoad = Number.isFinite(fs.pedal_load) ? fs.pedal_load : 7.5;
  const lite16Load = Number.isFinite(fs.lite16_load) ? fs.lite16_load : 27.5;
  const lite14Load = Number.isFinite(fs.lite14_load) ? fs.lite14_load : 25.5;
  const pedalBlock = fs.pedal_block === true, lite16Block = fs.lite16_block === true, lite14Block = fs.lite14_block === true;
  const full = unitShare(namLoad) + '%', pedalSuits = row.gear === 'pedal';
  const share1 = units => unitShare(units) + '% of a DSP';
  const option = (key, title, words, enabled) => {
    const made = (row.versions || []).find(version => version.key === key);
    return (
      <button className="btn" disabled={!enabled}
        style={{height: 'auto', display: 'grid', justifyItems: 'start', gap: 3, padding: '10px 12px', textAlign: 'left', whiteSpace: 'normal'}}
        onClick={() => onOptimize(key)}>
        <b>{title}{made ? ' · made (making it again replaces it)' : ''}</b><small className="note2">{words}</small>
      </button>
    );
  };
  return (
    <Dialog onClose={onClose}>
      <p>Make a lighter version of “{row.name}”. The original is kept.</p>
      {option('pedal', 'Pedal version', (pedalSuits ? '' : 'Pedal captures only. ') + 'About 30 seconds. ' + share1(pedalLoad) + ' instead of ' + full +
        '. Very close for boosts and overdrives, not for fuzz. ' + (pedalBlock ? 'Plays in the NAM Pedal block on your Floor.' : 'Plays once the Floor has the pedal firmware.'), pedalSuits)}
      {option('light16', 'Light version', 'About 10 minutes. Works for any capture. ' + (lite16Block ? share1(lite16Load) + ' instead of ' + full + '. Plays in the NAM Lite 16 block on your Floor.'
        : 'Saves nothing on the Floor until a firmware update; then about ' + share1(namLoad * 29 / 36) + ' instead of ' + full + '.'), true)}
      {lite14Block ? option('light14', 'Lighter version', 'About 10 minutes, like Light, with 2 layers fewer. ' + share1(lite14Load) + ' instead of ' + full +
        '. Plays in the NAM Lite 14 block on your Floor.', true) : null}
      <div className="btnrow" style={{justifyContent: 'flex-end'}}>
        {fs.tools && fs.tools.ready && fs.tools.removable ? (
          <button className="linkish" style={{marginRight: 'auto'}} onClick={onRemoveTools}
            title="Frees the space. Making a lighter version or Hear downloads them again.">Remove the training tools (1.4 GB)</button>
        ) : null}
        <button className="btn" onClick={onClose}>Cancel</button>
      </div>
    </Dialog>
  );
}

function LayersDialog({row, onClose, onLight}) {
  const [layers, setLayers] = useState('16');
  const [quality, setQuality] = useState('standard');
  return (
    <Dialog onClose={onClose}>
      <p>Train a lighter copy of “{row.name}” that keeps only the first layers, against the capture’s own bigger model (the .nam file must hold one).</p>
      <div className="btnrow">
        <span className="note2">Layers</span>
        <select className="lvpick" value={layers} onChange={event => setLayers(event.target.value)}>
          <option value="23">23 · ~48% DSP · refine</option><option value="20">20 · ~44% DSP</option>
          <option value="16">16 · ~39% DSP</option><option value="14">14 · ~37% DSP</option>
        </select>
        <span className="note2">Training</span>
        <select className="lvpick" value={quality} onChange={event => setQuality(event.target.value)}>
          <option value="quick">Quick · ~1.5 min</option><option value="standard">Standard · ~10 min</option>
          <option value="deep">Deep · ~30 min</option>
        </select>
      </div>
      <span className="note2">The Light share is an estimate from a Helix LT; the saving needs a firmware that skips the unused layers.</span>
      <div className="btnrow" style={{justifyContent: 'flex-end'}}>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn" title="16 layers, Quick: about 1.7 min, for the NAM Lite 16 block" onClick={() => onLight('16:quick')}>Pedal · fast</button>
        <button className="btn pri" onClick={() => onLight(layers + ':' + quality)}>Train</button>
      </div>
    </Dialog>
  );
}

function ToolsDialog({what, onClose, onGo, onDismiss}) {
  return (
    <Dialog onClose={onDismiss}>
      <p>Making lighter versions and hearing them needs the training tools: a one-time download of {DOWNLOAD} (about 1.4 GB on this PC once installed).
        It takes a few minutes, then {what === 'listen' ? 'Hear' : 'the version you chose'} starts by itself. The tools are PyTorch and Neural Amp
        Modeler, with helper scripts from helix-lt-nam, and they stay for every capture.</p>
      <div className="btnrow" style={{justifyContent: 'flex-end'}}>
        <button className="btn" onClick={onDismiss}>Not now</button>
        <button className="btn pri" style={{'--c': '176 112 224'}} onClick={onGo}>Download</button>
      </div>
    </Dialog>
  );
}

function SlotMeter({captures, irs, caption}) {
  const used = captures + irs;
  return (
    <div className="slots">
      <b>{used} of 128 slots used</b>
      <u><i style={{width: (100 * captures / 128) + '%'}} /><s style={{width: (100 * irs / 128) + '%'}} /></u>
      <span><i className="key" style={{background: '#b070e0'}} />{captures} captures  <i className="key" style={{background: '#f23091'}} />{irs} IRs</span>
      <span>{caption}</span>
    </div>
  );
}

function Versions({row, data, act, openDialog}) {
  const {state, session, usage} = data;
  const fs = data.floorStatus || {};
  const connected = !!fs.navigation && session === 'open', busy = !!fs.busy;
  const namLoad = Number.isFinite(fs.nam_load) ? fs.nam_load : 36, pedalLoad = Number.isFinite(fs.pedal_load) ? fs.pedal_load : 7.5;
  const lite16Load = Number.isFinite(fs.lite16_load) ? fs.lite16_load : 27.5, lite16Block = fs.lite16_block === true;
  const lite14Load = Number.isFinite(fs.lite14_load) ? fs.lite14_load : 25.5, lite14Block = fs.lite14_block === true;
  const notYet = key => key === 'pedal' && !fs.pedal_block ? 'Needs the pedal firmware'
    : key === 'light16' && !lite16Block ? 'Needs a firmware that skips layers'
    : key === 'light14' && !lite14Block ? 'Needs a firmware with the NAM Lite 14 block' : '';
  const chosen = row.defaultVersion || 'original', plays = chosen !== 'original' && notYet(chosen) ? 'original' : chosen;
  const share1 = units => unitShare(units) + '% of a DSP';
  const meta = key => key === 'light14' ? (lite14Block ? share1(lite14Load) : '~' + unitShare(namLoad * 27.7 / 36) + '% after a firmware update')
    : key === 'original' ? share1(namLoad) : key === 'pedal' ? share1(pedalLoad) : lite16Block ? share1(lite16Load) : '~' + unitShare(namLoad * 29 / 36) + '% after a firmware update';
  const ask2 = (doing, key) => act.libAsk('levels', {do: doing, arg: row.id, key});
  const loadedPreset = state && state.preset ? {setlist: state.preset.setlist, number: state.preset.number} : null;
  const blockSlots = ((state && state.blocks) || []).map(block => block.slot).filter(Number.isInteger);
  const listening = fs.listen && fs.listen.id === row.id ? fs.listen : null, source = typeof fs.listen_source === 'string' ? fs.listen_source : null;
  const onBlock = (() => {
    const slot = fs.block_slot, model = fs.block_model, slots = row.versionSlots || {};
    if (!Number.isInteger(slot)) return null;
    const version = {HD2_AmpNAMPedal: 'pedal', HD2_AmpNAMLite16: 'light16', HD2_AmpNAMLite14: 'light14'}[model];
    if (version) return (slots[version] || []).includes(slot) ? version : null;
    return model === 'HD2_AmpNAMLite' && (row.irSlots || []).includes(slot) ? 'original' : null;
  })();
  const connectNote = !connected ? (session === 'asking' ? 'Connecting to HX Edit…' : 'Making, hearing and choosing versions need the connection to HX Edit.') : '';
  return (
    <div style={{display: 'grid', gap: 7}}>
      <h5>Versions · {data.demo ? 'demo uses the selected one' : 'Put on the Floor uses the ticked one'}</h5>
      <div className="vers">
        {[{key: 'original'}, ...(row.versions || []).filter(version => VERSION_INFO[version.key])].map(version => {
          const info = VERSION_INFO[version.key], reason = notYet(version.key);
          const verdict = version.key === 'original' ? 'as it came' : version.quality === 'same' ? 'sounds the same' : version.quality === 'different' ? 'may sound different' : 'not compared';
          const place = workbenchVersionPlace(version.key === 'original' ? row.irSlots : (row.versionSlots || {})[version.key], usage, loadedPreset, blockSlots);
          const active = !!listening && (version.key === 'original' ? (listening.running ? listening.which : listening.playing) === 'original'
            : listening.key === version.key && (listening.running ? listening.which : listening.playing) === 'pedal');
          const showHear = connected && source;
          const showUse = connected && (onBlock === version.key || (version.key === 'original' ? (row.versions || []).some(item => VERSION_INFO[item.key] && !notYet(item.key)) : !reason));
          const acts = [];
          if (showHear) {
            acts.push(<button key="hear" className="btn sm" disabled={busy && !active} onClick={() => active ? act.libAsk('levels', {do: 'listenStop'}) : ask2('listen', version.key)}
              title={active ? 'Stop playing' : 'Play your ' + source + ' recording through the ' + (version.key === 'original' ? 'original' : info.name + ' version') + ' on this PC, not the Floor.'}>
              {active ? '■ Stop' : '▶ Hear'}</button>);
          }
          if (connected && onBlock === version.key) {
            acts.push(<span key="here" className="note2" style={{color: '#7fd48a', fontWeight: 600, alignSelf: 'center'}} title="The selected block plays this version now.">● On the block</span>);
          } else if (showUse) {
            acts.push(<button key="use" className="btn sm" disabled={busy || !fs.can_install} onClick={() => ask2('useVersion', version.key)}
              title={!fs.can_install ? 'Select a NAM block in the chain first.' : 'Put the ' + (version.key === 'original' ? 'original' : info.name) + ' version on the selected block. The preset is not saved.'}>Put on block</button>);
          }
          if (connected && place.removable) {
            acts.push(<button key="remove" className="btn sm" disabled={busy} onClick={async () => {
              const name = version.key === 'original' ? 'the original' : 'the ' + info.name + ' version';
              const slotWords = (place.slots.length === 1 ? 'slot ' : 'slots ') + place.slots.join(', ');
              if (await data.confirm('Remove ' + name + ' of “' + row.name + '” from the Floor? ' + slotWords[0].toUpperCase() + slotWords.slice(1) +
                (place.slots.length === 1 ? ' is' : ' are') + ' emptied. No preset opened in this editor uses it; presets not opened here are not known. It stays on this PC, so you can put it back.',
                data.demo ? 'Remove from demo' : 'Remove from Floor')) ask2('floorRemove', version.key);
            }}>{data.demo ? 'Remove from demo' : 'Remove from Floor'}</button>);
          }
          if (connected && version.key !== 'original') {
            acts.push(<button key="delete" className="vx" disabled={busy} aria-label={'Delete the ' + info.name + ' version from this PC'}
              onClick={async () => { if (await data.confirm('Delete the ' + info.name + ' version from this PC? The original capture stays, and you can make it again.', 'Delete version')) ask2('versionRemove', version.key); }}>✕</button>);
          }
          return (
            <div key={version.key} className={'ver' + (version.key === plays ? ' on' : '') + (connected && version.key === onBlock ? ' playing' : '')}>
              <button className="rd" disabled={!connected || busy || !!reason} title={reason || 'Put on the Floor uses the ' + (version.key === 'original' ? 'original' : info.name + ' version')}
                onClick={() => { if (version.key !== plays && connected) ask2('versionDefault', version.key); }} />
              <div title={info.detail + (Number.isFinite(version.error) ? ' Error ' + (100 * version.error).toFixed(1) + '% against the original.' : '')}>
                <b>{info.name}</b><small>{verdict}{reason ? ' · ' + reason.toLowerCase() : ''}</small>
                <small className={'vplace' + (place.slots.length ? ' floor' : '')}
                  title={place.slots.length ? 'Presets opened in this editor that use ' + (place.slots.length === 1 ? 'this slot' : 'these slots') + '; presets not opened here are not known.' : 'Kept in the library on this PC. Put on block puts it on the Floor.'}>{place.text}</small>
              </div>
              <em>{meta(version.key)}</em>
              {acts.length ? <div className="btnrow" style={{gridColumn: '2 / -1', gap: 6}}>{acts}</div> : null}
            </div>
          );
        })}
      </div>
      {connectNote ? <span className="note2">{connectNote}</span> : null}
      {connected && source === '' && !listening ? (
        <div className="btnrow"><span className="note2">Hear needs a recording of your guitar, once.</span>
          <button className="linkish" onClick={() => act.setView('open', 'level')}>Record it in Levels</button></div>
      ) : null}
      {listening && (listening.running || (listening.error && !String(fs.text || '').includes(listening.error))) ? (
        <span className="note2">{listening.running ? 'Rendering your ' + (listening.source || 'guitar') + ' recording through the original and the ' + (listening.label || 'version') + '…'
          : (listening.error || '')}</span>
      ) : null}
      {row.canTrain === false ? <span className="note2">This kept capture is a converted WAV: its original .nam file is needed to make a lighter version.</span> : null}
      {data.toolsRunning ? (
        <div className="btnrow"><span className="note2">Training tools: {data.toolsText || 'downloading'}…</span>
          <button className="btn sm" onClick={() => act.libAsk('levels', {do: 'toolsCancel'})}>Cancel</button></div>
      ) : data.toolsError && !data.toolsCancelled && !String(fs.text || '').includes(data.toolsError) ? <span className="note2">{data.toolsError}</span> : null}
      <div className="btnrow">
        {fs.can_optimize && row.canTrain !== false ? (
          <button className="btn sm" disabled={data.busy || data.optimizeRunning || data.lightRunning || data.toolsBusy}
            onClick={() => openDialog({kind: 'lighter', row})}>＋ Make a lighter version…</button>
        ) : null}
        {fs.can_train && row.canTrain !== false ? (
          <button className="btn sm" disabled={data.busy || data.lightRunning || data.optimizeRunning} title="The older trainer: pick how many layers (23, 20, 16, 14) and how long it trains"
            onClick={() => openDialog({kind: 'layers', row})}>Choose layers…</button>
        ) : null}
      </div>
      {data.optimize && data.optimizeRunning ? (
        <div className="btnrow"><span className="note2">Making a {((VERSION_INFO[data.optimize.key] || {}).name || 'Pedal')} version… step {data.optimize.step || 0} of {data.optimize.steps || 400}</span>
          <button className="btn sm" onClick={() => act.libAsk('levels', {do: 'optimizeCancel'})}>Cancel</button></div>
      ) : data.optimize && data.optimize.error && data.optimize.id === row.id ? <span className="note2">Could not make the version: {data.optimize.error}</span> : null}
      {data.lightText ? <div className="btnrow"><span className="note2">{data.lightText}</span>
        {data.lightRunning ? <button className="btn sm" onClick={() => act.libAsk('levels', {do: 'lightCancel'})}>Cancel</button> : null}</div> : null}
    </div>
  );
}

function FloorActions({row, data, act, openDialog}) {
  const fs = data.floorStatus || {}, busy = !!fs.busy, trial = fs.trial !== null && fs.trial !== undefined;
  const verified = ['verified', 'partial'].includes(row.slotState) && (row.irSlots || []).length, pending = (row.pendingSlots || []).length > 0;
  if (!fs.navigation && data.session !== 'open') {
    return <div style={{display: 'grid', gap: 8}}><h5>{data.demo ? 'In demo memory' : 'On the Floor'}</h5>
      <span className="note2">{data.session ? 'Connecting to HX Edit…' : 'Not connected to HX Edit: the Floor actions are not available. Open the library again to retry.'}</span></div>;
  }
  const taken = Array.isArray(fs.replace) ? fs.replace : [];
  const replace128 = taken.length === 1 && taken[0][0] === 128 ? taken[0] : null;
  return (
    <div style={{display: 'grid', gap: 8}}>
      <h5>{data.demo ? 'In demo memory' : 'On the Floor'}</h5>
      <div className="btnrow">
        <button className="btn pri" disabled={busy || !fs.can_install || pending}
          title={pending ? 'It is still being checked on the Floor.' : !fs.can_install ? (trial ? 'End the preview first.' : 'Select a NAM block in the chain first (Back to the chain), then come back.')
            : verified ? 'Put this capture (already in slot ' + row.irSlots.join(', ') + ') on the selected NAM block. The preset is not saved.'
              : 'Load it into the lowest empty slot of the Floor and put it on the selected NAM block. The preset is not saved.'}
          onClick={() => act.libAsk('levels', {do: verified ? 'use' : 'load', arg: row.id})}>
          {verified ? (data.demo ? 'Use on selected block' : 'Use on the selected block') : (data.demo ? 'Add to demo chain' : 'Put on the Floor')}
        </button>
        <button className="btn" disabled={busy || (!trial && !fs.can_audition)}
          title={trial ? 'Put the selected block back as it was' : fs.can_audition ? 'Try it on the selected NAM block in User IR 128. Nothing is kept until you put it on the Floor.' : 'Select a NAM block in the chain first.'}
          onClick={() => act.libAsk('levels', trial ? {do: 'end'} : {do: 'pick', arg: row.id})}>
          {trial ? 'End preview' : data.demo ? 'Preview (no audio)' : 'Preview'}
        </button>
      </div>
      {!busy && !trial && !fs.can_install && !fs.can_audition ? (
        <span className="note2">Put on the Floor and Preview work on the NAM block selected in the chain. Select one there (Back to the chain), then come back.</span>
      ) : null}
      {replace128 ? (
        <>
          <span className="note2">Slot 128 holds {String(replace128[1] || 'something')}. HX Edit Unbound has no record of putting it there.</span>
          <button className="btn danger" disabled={busy} onClick={() => openDialog({kind: 'replace128', name: String(replace128[1] || 'something')})}>Replace it and preview</button>
        </>
      ) : taken.length ? <ReplacePicker taken={taken} busy={busy} data={data} act={act} /> : null}
      {fs.text ? <span className="note2">{fs.text}</span> : null}
    </div>
  );
}

function ReplacePicker({taken, busy, data, act}) {
  const [slot, setSlot] = useState(taken[taken.length - 1][0]);
  const chosen = taken.find(entry => entry[0] === slot) || taken[taken.length - 1];
  return (
    <>
      <span className="note2">Every slot on the Floor is taken. Choose one to replace:</span>
      <div className="btnrow">
        <select className="lvpick" value={slot} onChange={event => setSlot(Number(event.target.value))}>
          {taken.map(([number, name, users]) => (
            <option key={number} value={number}>Slot {number} · {name}{users && users.length ? ' · used by ' + users.length + (users.length === 1 ? ' preset' : ' presets') : ''}</option>
          ))}
        </select>
        <button className="btn danger" disabled={busy} onClick={async () => {
          const users = (chosen && chosen[2]) || [];
          if (!await data.confirm('Replace what is in slot ' + slot + (chosen ? ' (' + chosen[1] + ')' : '') + ' with this capture?' +
            (users.length ? ' Presets that use it lose it: ' + users.slice(0, 8).join(', ') + (users.length > 8 ? ' and ' + (users.length - 8) + ' more' : '') + '. Presets not opened in this editor are not checked.' : ''), 'Replace')) return;
          act.libAsk('levels', {do: 'replace', arg: slot});
        }}>Replace</button>
      </div>
    </>
  );
}

function LibraryViewContent({data, actions, ask, confirm} = {}) {
  const context = useOptionalWorkbench();
  const act = actions || (context && context.actions) || {};
  const send = ask || (context && context.ask) || (act.libAsk ? (name, value) => act.libAsk(name, value) : () => {});
  const askConfirm = confirm || (context && context.confirm) || (() => Promise.resolve(false));
  const [dialog, setDialog] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const toolsSeen = useRef(0);
  const asked128 = useRef('');
  const modelData = data || (context && context.ui.libraryView);
  const expanded = modelData ? {...modelData, ask: send, confirm: askConfirm} : null;

  const fs = expanded && expanded.floorStatus || {};
  const toolsAsk = fs.tools && fs.tools.ask;
  useEffect(() => {
    if (toolsAsk && toolsAsk.n !== toolsSeen.current) {
      toolsSeen.current = toolsAsk.n;
      setDialog({kind: 'tools', what: toolsAsk.do});
    }
  }, [toolsAsk]);
  useEffect(() => {
    const taken = Array.isArray(fs.replace) ? fs.replace : [];
    if (taken.length === 1 && taken[0][0] === 128 && !fs.busy) {
      const name = String(taken[0][1] || 'something');
      if (asked128.current !== name) {
        asked128.current = name;
        const timer = setTimeout(() => setDialog({kind: 'replace128', name}), 0);
        return () => clearTimeout(timer);
      }
    } else if (!taken.length) asked128.current = '';
    return undefined;
  }, [fs.replace, fs.busy]);

  if (!expanded) return <div className="waiting">Reading the library…</div>;
  const {tab, library, state, catalog, filter, slot, usage, previews, session} = expanded;
  if (!catalog || !state) return <div className="waiting">Reading the library…</div>;
  const demo = !!expanded.demo;
  const all = (library && library.rows) || [];
  const connected = !!fs.navigation && session === 'open';
  const clearing = new Set(state.clearing || []);
  const loaded = state.preset ? {setlist: state.preset.setlist, number: state.preset.number} : null;
  const checked = new Set(slot.checked || []);
  let slotRows = [];
  if (tab === 'slots') {
    const rows = workbenchSlotRows(state.captures, state.irs, state.otherCaptures), here = new Map();
    for (const block of state.blocks || []) if (Number.isInteger(block.slot)) here.set(block.slot, 'Path ' + (block.dsp + 1));
    const versions = new Map((state.versionCaptures || []).filter(version => version && Number.isInteger(version.slot)).map(version => [version.slot, version]));
    const mine = workbenchLoadedUse(usage, loaded);
    slotRows = rows.map(row => {
      row.users = workbenchSlotUsers(usage, row.slot, loaded);
      row.here = here.has(row.slot);
      if (mine && !row.here && mine.slots.includes(row.slot)) row.users.push({setlist: mine.setlist, preset: mine.preset, name: mine.name + ' (as saved)'});
      const version = row.kind === 'capture' ? versions.get(row.slot) : null;
      row.libRow = row.kind !== 'capture' ? null : version ? all.find(capture => capture.id === version.id) || null : all.find(capture => (capture.irSlots || []).includes(row.slot)) || null;
      row.version = version ? String(version.version) : row.libRow ? 'original' : null;
      row.pictureUrls = row.kind === 'ir' ? (((catalog.models || {}).HD2_ImpulseResponse1024 || {}).pictures || []).slice()
        : pictureUrls(library, catalog, row.icon || (row.libRow && row.libRow.icon));
      return row;
    });
  }

  const openDialog = options => setDialog(options);
  const closeDialog = () => setDialog(null);
  const doClear = async rows => {
    closeDialog();
    if (await act.libClear(rows.map(row => row.slot))) {
      act.libSet({checked: []});
    }
  };
  const clearUnused = () => openDialog({kind: 'clearUnused', rows: workbenchUnusedVersions(slotRows)});
  const selectedSlot = slotRows.find(row => row.slot === slot.selected) || null;
  const slotCount = workbenchSlotCount(state.captures, state.irs, state.otherCaptures);
  const spare = workbenchUnusedVersions(slotRows);
  const counting = {
    captures: slotCount.captures + (state.slot128 ? 1 : 0), irs: slotCount.irs,
    used: slotCount.used + (state.slot128 ? 1 : 0),
  };
  const selectedRow = all.find(row => row.id === expanded.selected) || null;
  const rows = expanded.rows || [];

  const dialogView = dialog && dialog.kind === 'clear' ? (
    <ClearRowsDialog rows={dialog.rows} onClose={closeDialog} onClear={() => doClear(dialog.rows)} />
  ) : dialog && dialog.kind === 'clearUnused' ? (
    <ClearUnusedDialog rows={dialog.rows} onClose={closeDialog} onClear={() => doClear(dialog.rows)} />
  ) : dialog && dialog.kind === 'replace128' ? (
    <Replace128Dialog name={dialog.name} onClose={closeDialog} onGo={() => { closeDialog(); send('levels', {do: 'replace', arg: 128}); }} />
  ) : dialog && dialog.kind === 'lighter' ? (
    <LighterDialog row={dialog.row} fs={fs} onClose={closeDialog} onOptimize={key => { closeDialog(); send('levels', {do: 'optimize', arg: dialog.row.id, key}); }}
      onRemoveTools={() => { closeDialog(); send('levels', {do: 'toolsRemove'}); }} ask={send} />
  ) : dialog && dialog.kind === 'layers' ? (
    <LayersDialog row={dialog.row} onClose={closeDialog} onLight={key => { closeDialog(); send('levels', {do: 'light', arg: dialog.row.id, key}); }} />
  ) : dialog && dialog.kind === 'tools' ? (
    <ToolsDialog what={dialog.what} onClose={() => { closeDialog(); send('levels', {do: 'toolsDismiss'}); }}
      onDismiss={() => { closeDialog(); send('levels', {do: 'toolsDismiss'}); }}
      onGo={() => { closeDialog(); send('levels', {do: 'toolsDownload'}); }} />
  ) : null;

  if (tab === 'slots') {
      const shows = {
      all: () => true, captures: row => row.kind === 'capture', irs: row => row.kind === 'ir', free: () => false,
      here: row => row.here, none: row => !row.here && !row.users.length, spare: row => workbenchUnusedVersions([row]).length > 0,
    };
    const filterKeys = ['all', 'captures', 'irs', 'free', 'here', 'none', 'spare'];
    const labels = {all: 'In use', captures: 'Captures', irs: 'IRs', free: 'Free', here: 'This preset', none: 'None found', spare: 'Unused versions'};
    const counts = {
      all: slotRows.length + (state.slot128 ? 1 : 0), captures: slotRows.filter(shows.captures).length, irs: slotRows.filter(shows.irs).length,
      free: 127 - slotRows.length, here: slotRows.filter(shows.here).length, none: slotRows.filter(shows.none).length, spare: spare.length,
    };
    const q = slot.query || '';
    const activeShow = shows[slot.filter === 'free' ? 'all' : slot.filter] || shows.all;
    const match = row => (!q || row.name.toLowerCase().includes(q) || String(row.slot) === q) && activeShow(row);
    const previewName = state.slot128 && state.slot128.name;
    const previewOurs = previewName ? previews.find(preview => preview.name === previewName) : null;
    const previewPlaying = (state.blocks || []).some(block => block.slot === 128);
    const picked = slotRows.filter(row => checked.has(row.slot));
    const previewRow = previewName ? {slot: 128, name: previewName, kind: previewOurs ? 'preview' : 'other',
      users: workbenchSlotUsers(usage, 128, state.preset ? {setlist: state.preset.setlist, number: state.preset.number} : null), here: false, libRow: null} : null;
      const ranges = workbenchFreeRanges(slotRows.map(row => row.slot));
    const starts = new Map(ranges.map(([from, to]) => [from, to]));
    const list = [];
    for (let number = 1; number <= 127; number++) {
      if (starts.has(number)) {
        if (!q && ['all', 'free'].includes(slot.filter)) {
          const to = starts.get(number);
          list.push(<div className="free" key={'free' + number}><span>{number === to ? 'Slot ' + number + ' is free' : 'Slots ' + number + ' to ' + to + ' are free'}</span>
            <span>{to - number + 1} slot{to === number ? '' : 's'}</span></div>);
        }
        number = starts.get(number);
        continue;
      }
      const row = slotRows.find(item => item.slot === number);
      if (!row || slot.filter === 'free' || !match(row)) continue;
      const [words, cls] = workbenchUnusedVersions([row]).length ? ['Unused version', 'spare']
        : row.here ? ['This preset' + (row.users.length ? ' + ' + row.users.length + ' more' : ''), 'now']
          : [row.users.length ? row.users.length + ' preset' + (row.users.length === 1 ? '' : 's') : 'None found', ''];
      list.push(
        <div key={row.slot} className={'r' + (row.slot === slot.selected ? ' on' : '')} onClick={() => act.libSet({slotSelected: row.slot})}>
          <span className={'chk' + (checked.has(row.slot) ? ' on' : '') + (row.here ? ' off' : '')}
            title={row.here ? 'The loaded preset uses this slot' : 'Select it to clear it with others'}
            onClick={event => { event.stopPropagation(); if (row.here) return; act.libToggleCheck(row.slot); }}>
            {checked.has(row.slot) ? <span style={{display: 'contents'}} dangerouslySetInnerHTML={{__html: TICK}} /> : null}
          </span>
          <span className="no">{row.slot}</span>
          <FallbackImage urls={row.pictureUrls} small loading="lazy" alt="" />
          <b>{row.name}</b>
          <span className="kind"><i style={{background: row.kind === 'ir' ? '#f23091' : '#b070e0'}} />{row.kind === 'ir' ? 'IR'
            : 'Capture' + (VERSION_INFO[row.version] && row.version !== 'original' ? ' · ' + VERSION_INFO[row.version].name : '')}</span>
          <span className={'use ' + cls} title={[row.here ? 'The loaded preset' : '', ...row.users.map(user => number3(user.preset) + ' ' + user.name)].filter(Boolean).join('\n')}>{words}</span>
          <button className="btn sm" disabled={row.here || clearing.size > 0} title={row.here ? 'The loaded preset uses this slot: load another preset to clear it (as HX Edit’s own Clear)' : 'Take it off the Floor (asks first)'}
            onClick={event => { event.stopPropagation(); openDialog({kind: 'clear', rows: [row]}); }}>{clearing.has(row.slot) ? 'Clearing…' : 'Clear…'}</button>
        </div>,
      );
    }
    const hero = selectedSlot ? (
      <>
        <div className="hero" style={{backgroundImage: catalog.scenes && catalog.scenes.studio ? 'url("' + catalog.scenes.studio.small?.picture + '")' : ''}}>
          <FallbackImage urls={selectedSlot.pictureUrls} alt="" />
        </div>
        <div className="body">
          <h3>{selectedSlot.name}<span>slot {selectedSlot.slot}</span></h3>
          <div className="facts">
            <span>Kind</span><b>{selectedSlot.kind === 'ir' ? 'Impulse response (IR)' : 'NAM capture' + (selectedSlot.libRow ? ' · ' + String(selectedSlot.libRow.gearLabel).toLowerCase() : '')}</b>
            <span>In your library</span><b>{selectedSlot.kind === 'ir' ? 'No (a plain IR)' : selectedSlot.libRow ? 'Yes, on this PC' : 'Not found on this PC'}</b>
            <span>Used by</span><ul>{selectedSlot.here ? <li>The loaded preset</li> : null}{selectedSlot.users.map(user => <li key={user.setlist + ':' + user.preset}>{number3(user.preset)} {user.name}</li>)}{!selectedSlot.here && !selectedSlot.users.length ? <li>None found</li> : null}</ul>
            <span>Last checked</span><b>each preset when it was last opened here</b>
          </div>
          <div className="saywhat"><b>Clear</b> empties the slot on the Floor. {selectedSlot.libRow ? 'The capture stays in your library on this PC, so you can put it back. ' : selectedSlot.kind === 'ir' ? 'HX Edit Unbound keeps no copy of a plain IR. ' : ''}
            Presets that use slot {selectedSlot.slot} play nothing through that block until the slot is filled again.</div>
        </div>
        <div className="foot">
          <button className="btn" disabled={!selectedSlot.libRow} title={selectedSlot.libRow ? 'The capture in the NAM library' : 'Not a capture of the library on this PC'}
            onClick={() => act.libShowCapture(selectedSlot.libRow && selectedSlot.libRow.id)}>Show in the library</button>
          <span className="sp" />
          <button className="btn danger" disabled={selectedSlot.here || clearing.size > 0}
            onClick={() => openDialog({kind: 'clear', rows: [selectedSlot]})}>🗑 Clear slot {selectedSlot.slot}…</button>
        </div>
      </>
    ) : <><div /><div className="body">Nothing on the Floor yet.</div></>;
    return (
      <div className="fs">
        <aside className="lf">
            <h5>{demo ? 'Demo slots' : 'Floor slots'}</h5>
          {filterKeys.map(key => (
            <span key={key} style={{display: 'contents'}}>
              {key === 'here' ? <h5>Used by</h5> : null}
              <button className={'fr' + (slot.filter === key ? ' on' : '')} onClick={() => act.libSet({slotFilter: key})}><span>{labels[key]}</span><em className="num">{counts[key]}</em></button>
            </span>
          ))}
          <span className="grow" />
          <SlotMeter captures={counting.captures} irs={counting.irs} caption={demo ? 'Captures and IRs share 128 demo slots.' : 'Captures and IRs share the Floor’s 128 IR slots. Who uses a slot is known only for presets opened in this editor.'} />
        </aside>
        <div className="main">
            <div className="head">
                <div className="libtabs">{expanded.tabs.map(tabButton => (
              <button key={tabButton.key} className={tab === tabButton.key ? 'on' : ''} onClick={() => act.libSet({tab: tabButton.key})}>{tabButton.label}</button>
            ))}</div>
            <label className="search"><span style={{display: 'contents'}} dangerouslySetInnerHTML={{__html: SEARCH}} />
              <input type="search" placeholder="Search the slots" spellCheck={false} value={slot.query || ''}
                onChange={event => act.libSet({slotQuery: event.target.value})} /></label>
            <span className="sp" />
            <span className="many">
              {picked.length ? <button className="btn danger" disabled={clearing.size > 0} onClick={() => openDialog({kind: 'clear', rows: picked})}>🗑 Clear {picked.length} selected…</button> : null}
              {spare.length ? <button className="btn" disabled={clearing.size > 0} onClick={clearUnused}
                title="Empty the slots holding a Pedal, Light or Lighter version that no preset uses. The versions stay on this PC.">Clear unused versions ({spare.length})…</button> : null}
            </span>
          </div>
          <div className={'pv128' + (previewName && !previewPlaying ? ' left' : '')}>
                <div className="n num">128</div>
            <div>
              {!previewName ? <><b>Preview slot · empty</b><small>Previews play from this slot.</small></> : previewPlaying ? (
                <><b>Preview slot · a preview is playing</b><small>“{previewName}” is on a block of the loaded preset right now.</small></>
              ) : previewOurs ? (
                <><b>Preview slot · holds a preview that was left behind</b><small>“{previewName}”, from a preview on {dateOf(previewOurs.when)} that never ended. It is one of ours, so the next preview replaces it without asking.</small></>
              ) : (
                <><b>Preview slot · holds something with no record of ours</b><small>HX Edit Unbound has no record of putting “{previewName}” in slot 128. Previews play from this slot, so the next one asks before it replaces it.</small></>
              )}
            </div>
            {previewName && !previewPlaying ? (
              <button className="btn sm" disabled={clearing.has(128)} onClick={() => previewOurs && !previewOurs.onBlock
                ? act.libClear([128]) : openDialog({kind: 'clear', rows: [previewRow]})}>
                {previewOurs && !previewOurs.onBlock ? 'Clear it now' : 'Clear it…'}</button>
            ) : <span />}
          </div>
          <div className="rows">
                <div className="r h">{[...['', 'Slot', '', 'Name', 'Kind', 'Used by', '']].map((word, index) => <span key={index}>{word}</span>)}</div>
            {list}
            {!list.length && slot.filter !== 'free' && slot.filter !== 'all' ? <p className="note2">No slot matches.</p> : null}
          </div>
        </div>
        <aside className="side">
            {hero}
        </aside>
        {dialogView}
      </div>
    );
  }

  const count = test => all.filter(test).length;
  const gearOptions = Object.entries(library.gears || {}).map(([value, label]) => ({value, label, count: count(row => row.gear === value)})).filter(option => option.count);
  const said = expanded.words || {trouble: '', empty: '', none: ''};
  const heroStyle = catalog.scenes && catalog.scenes.studio ? {backgroundImage: 'url("' + (catalog.scenes.studio.small ? catalog.scenes.studio.small.picture : '') + '")'} : {};
  const source = selectedRow ? fromWords(selectedRow) : '';
  return (
    <div className="lib2">
      <aside className="lf">
        <h5>Library</h5>
        <button className={'fr' + (filter.where === 'all' ? ' on' : '')} onClick={() => act.libSet({where: 'all'})}><span>All captures</span><em className="num">{all.length}</em></button>
        <button className={'fr' + (filter.where === 'floor' ? ' on' : '')} onClick={() => act.libSet({where: 'floor'})}><span>{demo ? 'In this demo' : 'On the Floor'}</span><em className="num">{count(onFloor)}</em></button>
        <button className={'fr' + (filter.where === 'pc' ? ' on' : '')} onClick={() => act.libSet({where: 'pc'})}><span>Only on this PC</span><em className="num">{count(row => !onFloor(row))}</em></button>
        <h5>Kind</h5>
        {gearOptions.map(option => (
          <button key={option.value} className={'fr' + (filter.gear === option.value ? ' on' : '')} onClick={() => act.libSet({gear: filter.gear === option.value ? null : option.value})}>
            <span>{option.label}</span><em className="num">{option.count}</em></button>
        ))}
        <h5>Instrument</h5>
        {[['guitar', 'Guitar'], ['bass', 'Bass']].map(([instrument, label]) => (
          <button key={instrument} className={'fr' + (filter.instrument === instrument ? ' on' : '')} onClick={() => act.libSet({instrument: filter.instrument === instrument ? '' : instrument})}>
            <span>{label}</span><em className="num">{count(row => row.instrument === instrument || row.instrument === 'any')}</em></button>
        ))}
        <span className="grow" />
        <SlotMeter captures={counting.captures} irs={counting.irs} caption={demo ? 'Captures and IRs share 128 demo slots.' : 'Captures and IRs share the Floor’s 128 IR slots.'} />
      </aside>
      <div className="lm2">
        <div className="head">
          <div className="libtabs">{expanded.tabs.map(tabButton => (
            <button key={tabButton.key} className={tab === tabButton.key ? 'on' : ''} onClick={() => act.libSet({tab: tabButton.key})}>{tabButton.label}</button>
          ))}</div>
          <label className="search"><span style={{display: 'contents'}} dangerouslySetInnerHTML={{__html: SEARCH}} />
            <input type="search" placeholder="Search the library" spellCheck={false} value={filter.query || ''}
              onChange={event => act.libSet({query: event.target.value})} /></label>
          <select className="lvpick" value={filter.sort} onChange={event => act.libSet({sort: event.target.value})}>
            <option value="newest">Newest first</option><option value="name">By name</option><option value="kind">By kind</option><option value="slot">By Floor slot</option>
          </select>
          <div className="seg2 layout">
            {['pictures', 'list'].map(value => (
              <button key={value} className={filter.layout === value ? 'on' : ''} onClick={() => act.libSet({layout: value})}>{value === 'pictures' ? 'Pictures' : 'List'}</button>
            ))}
          </div>
          <span className="sp" />
          <button className="btn" onClick={() => act.setView('open', 'tone')}>☁ Find more on TONE3000</button>
          <span style={{position: 'relative'}}>
            <button className="btn pri" onClick={() => setMenuOpen(open => !open)}>Import .nam files ▾</button>
            {menuOpen ? (
              <div className="lmenu">
                <button onClick={() => { setMenuOpen(false); send('choose', {kind: 'nam'}); }}>NAM files…<small>Choose one or more .nam files</small></button>
                <button onClick={() => { setMenuOpen(false); send('choose', {kind: 'namFolder'}); }}>A folder…<small>Every .nam file in it and its subfolders</small></button>
              </div>
            ) : null}
          </span>
        </div>
        <div className={filter.layout === 'pictures' ? 'cg5' : 'lrows'}>
          {said.trouble ? <div className="libtrouble">{said.trouble}{library.problem && library.problem.folder ? <small>Library folder: {library.problem.folder}</small> : null}</div> : null}
          {filter.layout === 'pictures' ? rows.map(row => {
            const light = (row.versions || []).find(version => version.key === row.defaultVersion);
            return (
              <button key={row.id} className={'cc' + (row.id === expanded.selected ? ' on' : '')} title={row.name} onClick={() => act.libSet({selected: row.id})}>
                <span className={'where' + ((row.irSlots || []).length ? ' fl' : '')}>{(row.irSlots || []).length ? (demo ? 'Demo · slot ' : 'Floor · slot ') + row.irSlots.join(', ') : (row.pendingSlots || []).length ? 'Going to the Floor…' : 'On this PC'}</span>
                {light ? <span className="lt">{light.label}</span> : null}
                <FallbackImage urls={pictureUrls(library, catalog, row.icon)} small loading="lazy" alt="" />
                <b>{row.name}</b>
                <small>{(row.gearLabel || 'Unsorted') + (fromWords(row) === 'tone3000' ? ' · from TONE3000' : fromWords(row) === 'file' ? ' · from a file' : '')}</small>
              </button>
            );
          }) : (
            <>
              <div className="lr2 h">{[...['', 'Name', 'Kind', 'Instrument', demo ? 'In this demo' : 'On the Floor', 'Added']].map((word, index) => <span key={index}>{word}</span>)}</div>
              {rows.map(row => (
                <button key={row.id} className={'lr2' + (row.id === expanded.selected ? ' on' : '')} onClick={() => act.libSet({selected: row.id})}>
                  <FallbackImage urls={pictureUrls(library, catalog, row.icon)} small loading="lazy" alt="" />
                  <b>{row.name}</b><span>{row.gearLabel || 'Unsorted'}</span>
                  <span>{(library.instruments || {})[row.instrument] || row.instrument || ''}</span>
                  <span className="num">{(row.irSlots || []).length ? 'slot ' + row.irSlots.join(', ') : '—'}</span>
                  <span>{row.added ? dateOf(row.added) : ''}</span>
                </button>
              ))}
            </>
          )}
          {said.empty ? <p className="note2">{said.empty}</p> : null}
          {!rows.length && !said.empty && !said.trouble ? <p className="note2">{said.none}</p> : null}
        </div>
      </div>
      <aside className="cd">
        {selectedRow ? (
          <>
            <div className="hero" style={heroStyle}>
              <FallbackImage urls={pictureUrls(library, catalog, selectedRow.icon)} alt="" />
              <button className="btn" onClick={() => act.libPicture(selectedRow)}>Change picture…</button>
            </div>
            <div className="body">
              <h3>{selectedRow.name}<span>{selectedRow.added ? 'added ' + dateOf(selectedRow.added) : ''}</span></h3>
              <dl className="kv2">
                <dt>Kind</dt><dd style={{display: 'grid', gap: 6}}>
                  <select value={selectedRow.gear} onChange={event => act.libAsk('library', {do: 'gear', id: selectedRow.id, value: event.target.value})}>
                    {!library.gears[selectedRow.gear] ? <option value="">Unsorted</option> : null}
                    {Object.entries(library.gears || {}).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                  <select value={selectedRow.instrumentChosen ? selectedRow.instrument : ''} onChange={event => act.libAsk('library', {do: 'instrument', id: selectedRow.id, value: event.target.value})}>
                    <option value="">Automatic ({(library.instruments || {})[selectedRow.instrument] || selectedRow.instrument})</option>
                    {Object.entries(library.instruments || {}).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </dd>
                <dt>From</dt><dd>
                  {source === 'tone3000' ? <>TONE3000 · <button className="linkish" onClick={() => act.libAsk('library', {do: 'openSource', id: selectedRow.id})}>open its page</button></>
                    : source === 'file' ? 'A file on this PC' : source ? selectedRow.source : '—'}
                </dd>
                <dt>{demo ? 'In this demo' : 'On the Floor'}</dt>
                <dd>
                  {(selectedRow.irSlots || []).length ? (
                    <><b style={{fontWeight: 600}}>{((selectedRow.irSlots || []).length > 1 ? 'Slots ' : 'Slot ') + selectedRow.irSlots.join(', ')}</b>
                      {selectedRow.slotState && selectedRow.slotState !== 'verified' ? <span className="note2"> (being checked)</span>
                        : (selectedRow.rememberedSlots || []).length ? <span className="note2"> (remembered; read again before use)</span> : null}</>
                  ) : <span className="note2">{(selectedRow.pendingSlots || []).length ? 'Going to slot ' + selectedRow.pendingSlots.join(', ') + '…' : 'Not on the Floor yet'}</span>}
                </dd>
              </dl>
              <FloorActions row={selectedRow} data={expanded} act={act} openDialog={openDialog} />
              <Versions row={selectedRow} data={{...expanded, toolsRunning: !!(fs.tools && fs.tools.running), toolsText: fs.tools && fs.tools.text,
                toolsError: fs.tools && fs.tools.error, toolsCancelled: fs.tools && fs.tools.cancelled, toolsBusy: !!(fs.tools && fs.tools.running),
                optimize: fs.optimize, optimizeRunning: !!(fs.optimize && fs.optimize.running), lightRunning: !!(fs.light && fs.light.running),
                lightText: lightWords(fs.light)}} act={act} openDialog={openDialog} />
            </div>
            <div className="foot">
              <span className="sp" />
              <button className="btn" title="Copy the capture’s .nam file to a folder of your choice" onClick={() => send('choose', {kind: 'export', id: selectedRow.id})}>Export…</button>
              <button className="btn danger" title="Delete it from the library on this PC. The Floor keeps what it has: its slot is not cleared."
                onClick={async () => {
                  if (await askConfirm('Delete “' + selectedRow.name + '” from the library on this PC? Its file and its versions are deleted here. ' +
                    ((selectedRow.irSlots || []).length ? 'The Floor keeps it in slot ' + selectedRow.irSlots.join(', ') + ': that slot is not cleared.' : 'It is not on the Floor.'), 'Delete')) {
                    act.libAsk('library', {do: 'remove', id: selectedRow.id});
                  }
                }}>Delete from this PC…</button>
            </div>
          </>
        ) : <><div /><div className="lvempty">Pick a capture to see it here.</div></>}
      </aside>
      {dialogView}
    </div>
  );
}

class LibraryErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = {error: null};
  }
  static getDerivedStateFromError(error) {
    return {error};
  }
  componentDidCatch(error, info) {
    console.error('Library view failed', error, info.componentStack);
  }
  render() {
    return this.state.error
      ? <div className="waiting">The library view could not be shown.</div>
      : this.props.children;
  }
}

export default function LibraryView(props = {}) {
  return (
    <LibraryErrorBoundary>
      <LibraryViewContent {...props} />
    </LibraryErrorBoundary>
  );
}

function lightWords(light) {
  if (!light) return '';
  const pct = value => Number.isFinite(value) ? (100 * value).toFixed(2) + '%' : '';
  if (light.running) return (light.name ? light.name + ': ' : '') + (light.step ? 'step ' + light.step + ' / ' + light.steps + ' · error ' + pct(light.best) : 'Preparing…');
  if (light.done) return 'Done. Error ' + (light.before != null ? pct(light.before) + ' (full) → ' : '') + pct(light.after) + ' (' + light.layers + ' layers).';
  if (light.error) return light.cancelled ? 'Cancelled.' : light.error;
  return '';
}
