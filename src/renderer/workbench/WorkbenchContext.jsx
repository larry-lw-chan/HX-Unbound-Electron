import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef } from 'react';
import { useHostBridge } from '../shared/host/useHostBridge.js';
import { startWorkbenchEngine } from './engine.js';

const WorkbenchContext = createContext(null);

const serverFields = ['catalog', 'state', 'dsp', 'dspCosts', 'look', 'floor', 'library', 'session', 'tone', 'notice', 'options'];
const initial = {
  serverVersion: 0,
  ui: {toast: '', sticky: '', firmwareDismissed: '', confirm: null, rename: null, picker: null,
    pendingPick: null, drawer: null, view: null, rail: null, picturePicker: null,
    snapshots: null, snapshotRename: null, viewHeader: null, presetBar: null, presetRename: null,
    presetList: null, presetListOpen: false, appMenu: null, transport: null, presetGrid: null,
    presetDrawer: null, stage: null, tool: null, mini: null, leave: null, tunerOpen: false,
    toneOpenError: null, libraryDrag: null},
};

function emptyServer() {
  const server = Object.fromEntries(serverFields.map(name => [name, null]));
  return {...server, options: {}, pins: [], usage: [], previews: [], toneTray: null,
    visible: typeof window === 'undefined' || !window.hxWebview};
}

function applyServerMessage(server, message) {
  if (!message || typeof message !== 'object') return;
  if (message.type === 'notice') { server.notice = String(message.text || ''); return; }
  if (message.type === 'pins') { server.pins = Array.isArray(message.pins) ? message.pins.filter(key => typeof key === 'string') : []; return; }
  if (message.type === 'usage') { server.usage = Array.isArray(message.usage) ? message.usage : []; return; }
  if (message.type === 'previews') { server.previews = Array.isArray(message.previews) ? message.previews : []; return; }
  if (message.type === 'dspCosts') { server.dspCosts = message.costs && typeof message.costs === 'object' ? message.costs : {}; return; }
  if (message.type === 'shown') { server.visible = message.shown === true; return; }
  if (message.type === 'session') {
    if (message.kind === 'tone') server.toneTray = message.data || null;
    else if (message.kind === 'toneEnded') server.toneTray = null;
    return;
  }
  if (!serverFields.includes(message.type)) return;
  server[message.type] = message.type === 'options' ? (message.options || {}) : (message[message.type] ?? null);
}

const UI_PATCH = {
  ui: action => action.patch || {},
  toast: action => ({toast: String(action.text || ''), confirm: null}),
  'clear-toast': (action, state) => state.ui.toast ? {toast: ''} : {},
  sticky: action => ({sticky: String(action.text || '')}),
  'firmware-dismiss': action => ({firmwareDismissed: String(action.text || '')}),
  confirm: action => ({confirm: action.confirm || null}),
  rename: action => ({rename: action.rename || null}),
  picker: action => ({picker: action.picker || null}),
  'pending-pick': action => ({pendingPick: action.pendingPick || null}),
  drawer: action => ({drawer: action.drawer || null}),
  view: action => ({view: action.view || null}),
  rail: action => ({rail: action.rail || null}),
  'picture-picker': action => ({picturePicker: action.row || null}),
  snapshots: action => ({snapshots: action.snapshots || null}),
  'snapshot-rename': action => ({snapshotRename: action.rename || null}),
  'view-header': action => ({viewHeader: action.header || null}),
  'preset-bar': action => ({presetBar: action.bar || null}),
  'preset-rename': action => ({presetRename: action.rename || null}),
  'preset-list': action => ({presetList: action.list || null}),
  'preset-list-open': action => ({presetListOpen: !!action.open}),
  'app-menu': action => ({appMenu: action.menu || null}),
  transport: action => ({transport: action.transport || null}),
  'preset-grid': action => ({presetGrid: action.grid || null}),
  'preset-drawer': action => ({presetDrawer: action.drawer || null}),
  stage: action => ({stage: action.stage || null}),
  'tuner-toggle': (action, state) => ({tunerOpen: !state.ui.tunerOpen}),
};

function reducer(state, action) {
  if (action.type === 'server-changed') return {...state, serverVersion: state.serverVersion + 1};
  const patch = UI_PATCH[action.type] && UI_PATCH[action.type](action, state);
  return patch ? {...state, ui: {...state.ui, ...patch}} : state;
}

export function WorkbenchProvider({children}) {
  const bridge = useHostBridge();
  const [state, dispatch] = useReducer(reducer, initial);
  const serverState = useRef(null);
  if (!serverState.current) serverState.current = emptyServer();
  const onServerMessage = useCallback(message => {
    applyServerMessage(serverState.current, message);
    dispatch({type: 'server-changed'});
    if (message && message.type === 'notice') dispatch({type: 'toast', text: String(message.text || '')});
  }, []);
  const confirmSeq = useRef(0), confirmResolvers = useRef(new Map());
  const actions = useRef({}).current;
  const confirm = useCallback((message, okLabel, withInput) => new Promise(resolve => {
    const id = ++confirmSeq.current;
    confirmResolvers.current.set(id, resolve);
    dispatch({type: 'confirm', confirm: {
      id, message: String(message || ''), okLabel: String(okLabel || 'OK'),
      withInput: withInput !== undefined, initial: typeof withInput === 'string' ? withInput : '',
    }});
  }), []);
  const answerConfirm = useCallback((id, answer) => {
    const resolve = confirmResolvers.current.get(id);
    confirmResolvers.current.delete(id);
    dispatch({type: 'confirm', confirm: null});
    if (resolve) resolve(answer);
  }, []);
  const engineStarted = useRef(false);
  useEffect(() => {
    if (engineStarted.current) return;
    engineStarted.current = true;
    startWorkbenchEngine(bridge, onServerMessage, dispatch, confirm, actions, serverState.current);
  }, [bridge, onServerMessage, dispatch, confirm, actions]);
  const overlayOpen = !!(state.ui.confirm || state.ui.leave || state.ui.picturePicker || state.ui.sticky);
  useEffect(() => { actions.setOverlayOpen?.(overlayOpen); }, [overlayOpen, actions]);
  useEffect(() => {
    if (!state.ui.toast) return undefined;
    const timer = setTimeout(() => dispatch({type: 'clear-toast'}), 6000);
    return () => clearTimeout(timer);
  }, [state.ui.toast]);
  const server = serverState.current;
  const value = useMemo(() => ({
    ...server, server, ui: state.ui, dispatch, ask: bridge.ask,
    bridge, onServerMessage, confirm, answerConfirm, actions,
  }), [state, dispatch, bridge, onServerMessage, confirm, answerConfirm, server]);
  return <WorkbenchContext.Provider value={value}>{children}</WorkbenchContext.Provider>;
}

export function useWorkbench() {
  const value = useContext(WorkbenchContext);
  if (!value) throw new Error('useWorkbench must be used inside WorkbenchProvider');
  return value;
}

export function useOptionalWorkbench() {
  return useContext(WorkbenchContext);
}
