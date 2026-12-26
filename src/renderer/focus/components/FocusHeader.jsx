import { useEffect, useRef, useState } from 'react';
import Toast from '../../shared/components/Toast.jsx';
import { useFocus } from '../FocusContext.jsx';
import { useFocusLook } from '../hooks/useFocusLook.js';
import FocusChainStrip from './FocusChainStrip.jsx';

export default function FocusHeader() {
  const {state, dsp, look, lookOpen, floorPreview, toast, dispatch, ask} = useFocus();
  const view = useFocusLook();
  const block = view.current();
  const [presetOpen, setPresetOpen] = useState(false);
  const [snapOpen, setSnapOpen] = useState(false);
  const [presetLeft, setPresetLeft] = useState(0);
  const [snapLeft, setSnapLeft] = useState(0);
  const presetRef = useRef(null), snapRef = useRef(null), presetListRef = useRef(null);
  const preset = state && state.preset;
  const names = (state && state.snapshots) || [];
  const on = state ? state.snapshot : undefined;
  const listed = !!preset && Array.isArray(state.presets) && state.presets.length > 0;
  const hasSnap = Number.isInteger(on) && on >= 0 && on < names.length;

  useEffect(() => { if (!listed) setPresetOpen(false); }, [listed]);
  useEffect(() => { if (!hasSnap) setSnapOpen(false); }, [hasSnap]);
  useEffect(() => {
    if (!presetOpen) return;
    const row = presetListRef.current && presetListRef.current.querySelector('.cur');
    if (row) row.scrollIntoView({block: 'center'});
  }, [presetOpen]);
  useEffect(() => {
    if (!presetOpen && !snapOpen) return undefined;
    const down = event => {
      if (snapOpen && !event.target.closest('#snapList, #snapButton')) setSnapOpen(false);
      if (presetOpen && !event.target.closest('#presetList, #presetButton, #preset')) setPresetOpen(false);
    };
    addEventListener('pointerdown', down);
    return () => removeEventListener('pointerdown', down);
  }, [presetOpen, snapOpen]);
  useEffect(() => {
    if (!presetOpen && !snapOpen) return undefined;
    const key = event => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setPresetOpen(false);
      setSnapOpen(false);
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, [presetOpen, snapOpen]);

  const openPresets = () => {
    setSnapOpen(false);
    setPresetLeft(presetRef.current ? presetRef.current.offsetLeft : 0);
    setPresetOpen(true);
  };
  const closePresets = () => setPresetOpen(false);
  const openSnapshots = () => {
    setPresetOpen(false);
    setSnapLeft(snapRef.current ? snapRef.current.offsetLeft : 0);
    setSnapOpen(true);
  };
  const listPresets = state ? (state.presets || []) : [];
  const at = preset ? preset.number : -1;

  return (
    <header className="bar">
      <div className="row1">
        <div className="bar-left">
          <div className="switch" id="preset" hidden={!preset}>
            <button className="step" id="presetPrev" title="Previous preset" aria-label="Previous preset"
              onClick={() => { closePresets(); ask('preset', 'previous'); }}>
              <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 2 4 7l5 5" /></svg>
            </button>
            <button ref={presetRef} className="name" id="presetButton" title={listed && !presetOpen ? 'Choose a preset' : ''}
              aria-expanded={presetOpen} disabled={!listed} onClick={() => presetOpen ? closePresets() : openPresets()}>
              <span className="num" id="presetNum">{preset ? String(preset.number).padStart(3, '0') : ''}</span>
              <span id="presetName">{preset ? preset.name || '' : ''}</span>
              <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 5l5 5 5-5" /></svg>
            </button>
            <button className="step" id="presetNext" title="Next preset" aria-label="Next preset"
              onClick={() => { closePresets(); ask('preset', 'next'); }}>
              <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 2l5 5-5 5" /></svg>
            </button>
          </div>
          <button ref={snapRef} className="snap" id="snapButton" title={snapOpen ? '' : 'Choose a snapshot'}
            aria-expanded={snapOpen} hidden={!hasSnap} onClick={() => snapOpen ? setSnapOpen(false) : openSnapshots()}>
            <i id="snapNum">{hasSnap ? on + 1 : ''}</i><span id="snapName">{hasSnap ? names[on] || 'Snapshot ' + (on + 1) : ''}</span>
            <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 5l5 5 5-5" /></svg>
          </button>
        </div>
        <div className="bar-right">
          <div className="pair">
            <button className="icon" id="undo" title="Undo (Ctrl+Z)" aria-label="Undo"
              disabled={!!state && state.undo === false} onClick={() => ask('undo')}>
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 3 2 6l3 3" /><path d="M2 6h7a4 4 0 0 1 0 8H6" /></svg>
            </button>
            <button className="icon" id="redo" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" onClick={() => ask('redo')}>
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M11 3l3 3-3 3" /><path d="M14 6H7a4 4 0 0 0 0 8h3" /></svg>
            </button>
          </div>
          <div className="dsp" id="dsp" aria-label="DSP load">
            {(dsp || []).map((item, index) => !item || typeof item.used !== 'number'
              ? <div key={index} hidden />
              : (
                <div key={index} className={item.level || ''}>
                  <span>DSP {index + 1}</span>
                  <i><b style={{width: Math.min(100, 100 * item.used / item.budget) + '%'}} /></i>
                  <span>{item.used + '/' + item.budget}</span>
                </div>
              ))}
          </div>
          <div className="views">
            <button className="pill" id="lookButton" aria-pressed={lookOpen} aria-expanded={lookOpen}
              title="Backgrounds and pictures, for this preset or for all" hidden={!look}
              onClick={() => lookOpen ? dispatch({type: 'close-look'})
                : dispatch({type: 'open-look', tab: block ? 'block' : 'preset'})}>
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="1.5" y="2.5" width="13" height="11" rx="1.5" /><path d="M1.5 10.5l3.5-3.5 3 3 2.5-2.5 4 4" /><circle cx="10.6" cy="5.8" r="1.1" fill="currentColor" stroke="none" /></svg>
              Change look
            </button>
            <button className="pill" id="floorToggle" aria-pressed={floorPreview}
              onClick={() => dispatch({type: 'floor-preview', on: !floorPreview})}>Floor preview</button>
          </div>
        </div>
      </div>

      <div className="viewsw" role="group" aria-label="View">
        <button id="back" aria-pressed="false" title="Back to the editor (Esc)" onClick={() => ask('exit')}>Editor</button>
        <button className="on" aria-pressed="true" tabIndex={-1}>Focus</button>
      </div>
      <FocusChainStrip />
      <div ref={presetListRef} className="drop presets" id="presetList" hidden={!presetOpen} style={{left: presetLeft}}>
        {listPresets.map((name, index) => (
          <button key={index} className={index === at ? 'cur' : ''}
            onClick={() => { if (index !== at) ask('preset', index); closePresets(); }}>
            <span>{String(index).padStart(3, '0')}</span><span>{name}</span>
          </button>
        ))}
      </div>
      <div className="drop" id="snapList" hidden={!snapOpen} style={{left: snapLeft}}>
        {names.map((name, index) => (
          <button key={index} className={index === on ? 'cur' : ''}
            onClick={() => { ask('snapshot', index); setSnapOpen(false); }}>
            <span>{index + 1}</span><span>{name || 'Snapshot ' + (index + 1)}</span>
          </button>
        ))}
      </div>
      <Toast text={toast} onDismiss={() => dispatch({type: 'clear-toast'})} />
    </header>
  );
}
