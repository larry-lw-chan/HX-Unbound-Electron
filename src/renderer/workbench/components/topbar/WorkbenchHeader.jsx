import SnapshotBar from './SnapshotBar.jsx';
import PresetDropdown from './PresetDropdown.jsx';
import AppMenu from './AppMenu.jsx';
import PresetBar from './PresetBar.jsx';
import Toast from '../../../shared/components/Toast.jsx';
import { useWorkbench } from '../../WorkbenchContext.jsx';

export default function WorkbenchHeader() {
  const {ui, dispatch, actions} = useWorkbench();
  const transport = ui.transport || {
    undoDisabled: true, redoDisabled: true, undoBusy: false, redoBusy: false, tempo: null,
  };
  return (
<header className="top" id="top">
    <div className="logo"><button id="menuButton" title="HX Edit Unbound: the layout, and HX Edit's menu bar" aria-label="HX Edit Unbound menu" aria-expanded={!!ui.appMenu}
      onClick={() => actions.current && actions.current.toggleMenu && actions.current.toggleMenu()}><svg className="app" viewBox="0 0 32 32" fill="none"><defs><linearGradient id="ubx" x1="6" y1="6" x2="26" y2="26" gradientUnits="userSpaceOnUse"><stop stopColor="#9b84f6"/><stop offset=".5" stopColor="#5fa8f2"/><stop offset="1" stopColor="#3fd3c8"/></linearGradient><radialGradient id="ubt" cx=".5" cy=".45" r=".7"><stop stopColor="#231f31"/><stop offset="1" stopColor="#14121c"/></radialGradient></defs><rect x=".5" y=".5" width="31" height="31" rx="7" fill="url(#ubt)" stroke="rgb(255 255 255 / .09)"/><path d="M7.5 8l6.3 8-6.3 8M24.5 8l-6.3 8 6.3 8" stroke="url(#ubx)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/></svg><svg className="caret" viewBox="0 0 8 8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M1 2.5l3 3 3-3"/></svg></button></div>
    <PresetBar />
    <button className="icon" id="save" title="Save the preset to the Floor (HX Edit's Save Preset, Ctrl+S)" aria-label="Save"
      onClick={() => actions.current && actions.current.savePreset && actions.current.savePreset()}><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"><path d="M3 2.5h8l2.5 2.5v8.5h-10.5z"/><path d="M5.5 2.5v3.5h4.5v-3.5M5.5 13.5v-4h5v4"/></svg></button>
    <SnapshotBar />
    <div className="pair">
      <button className={'icon' + (transport.undoBusy ? ' busy' : '')} id="undo" title="Undo (Ctrl+Z)" aria-label="Undo"
        disabled={transport.undoDisabled} onClick={() => actions.current && actions.current.undo && actions.current.undo()}>
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5.5 3 2.5 6l3 3"/><path d="M2.5 6h7a4 4 0 0 1 0 8H7"/></svg>
      </button>
      <button className={'icon' + (transport.redoBusy ? ' busy' : '')} id="redo" title="Redo (Ctrl+Shift+Z)" aria-label="Redo"
        disabled={transport.redoDisabled} onClick={() => actions.current && actions.current.redo && actions.current.redo()}>
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M10.5 3l3 3-3 3"/><path d="M13.5 6h-7a4 4 0 0 0 0 8H9"/></svg>
      </button>
    </div>
    <span className="grow"></span>
    <button className="icon tuner-btn" id="tuner" title="Tuner (microphone, or the Helix's USB input when the PC offers it)" aria-label="Tuner"
      onClick={() => actions.current && actions.current.toggleTuner && actions.current.toggleTuner()}><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M2 11a6 6 0 0 1 12 0"/><path d="M8 11 5.5 5.5"/><path d="M8 2v1.5"/></svg><span>Tuner</span></button>
    <div className="tempo num" id="tempo" title="The preset's tempo" hidden={transport.tempo === null}><span id="tempoValue">{transport.tempo ?? ''}</span><small>bpm</small></div>
    <div className="view" role="group" aria-label="View"><button className="on" aria-pressed="true">Editor</button><button id="toFocus" aria-pressed="false" title="Focus Mode: the selected block, large, in its scene"
      onClick={() => actions.current && actions.current.toFocus && actions.current.toFocus()}>Focus</button></div>
    <PresetDropdown />
    <AppMenu />
    <Toast text={ui.toast} onDismiss={() => dispatch({type: 'clear-toast'})} />
  </header>
  );
}
