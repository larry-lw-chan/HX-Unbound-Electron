import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef } from 'react';
import { useHostBridge } from '../shared/host/useHostBridge.js';
import { startWorkbenchEngine } from './engine.js';

const WorkbenchContext = createContext(null);

const serverFields = ['catalog', 'state', 'dsp', 'dspCosts', 'look', 'floor', 'library', 'session', 'tone', 'notice', 'options'];
const initial = {
  server: Object.fromEntries(serverFields.map(name => [name, null])),
  ui: {toast: '', sticky: '', firmwareDismissed: '', confirm: null, rename: null, picker: null,
    pendingPick: null, drawer: null, view: null, rail: null, picturePicker: null,
    snapshots: null, snapshotRename: null, viewHeader: null, presetBar: null, presetRename: null,
    presetList: null, presetListOpen: false, appMenu: null, transport: null, presetGrid: null,
    presetDrawer: null, stage: null, tool: null, mini: null, leave: null},
};

function reducer(state, action) {
  if (action.type === 'server-message') {
    const message = action.message;
    if (!message || typeof message !== 'object') return state;
    if (message.type === 'notice') {
      return {...state, server: {...state.server, notice: String(message.text || '')},
        ui: {...state.ui, toast: String(message.text || '')}};
    }
    if (serverFields.includes(message.type)) {
      return {...state, server: {...state.server, [message.type]: message[message.type] ?? null}};
    }
    return state;
  }
  const patch = action.patch || {};
  switch (action.type) {
    case 'ui': return {...state, ui: {...state.ui, ...patch}};
    case 'toast': return {...state, ui: {...state.ui, toast: String(action.text || ''), confirm: null}};
    case 'clear-toast': return state.ui.toast ? {...state, ui: {...state.ui, toast: ''}} : state;
    case 'sticky': return {...state, ui: {...state.ui, sticky: String(action.text || '')}};
    case 'firmware-dismiss': return {...state, ui: {...state.ui, firmwareDismissed: String(action.text || '')}};
    case 'confirm': return {...state, ui: {...state.ui, confirm: action.confirm || null}};
    case 'rename': return {...state, ui: {...state.ui, rename: action.rename || null}};
    case 'picker': return {...state, ui: {...state.ui, picker: action.picker || null}};
    case 'pending-pick': return {...state, ui: {...state.ui, pendingPick: action.pendingPick || null}};
    case 'drawer': return {...state, ui: {...state.ui, drawer: action.drawer || null}};
    case 'view': return {...state, ui: {...state.ui, view: action.view || null}};
    case 'rail': return {...state, ui: {...state.ui, rail: action.rail || null}};
    case 'picture-picker': return {...state, ui: {...state.ui, picturePicker: action.row || null}};
    case 'snapshots': return {...state, ui: {...state.ui, snapshots: action.snapshots || null}};
    case 'snapshot-rename': return {...state, ui: {...state.ui, snapshotRename: action.rename || null}};
    case 'view-header': return {...state, ui: {...state.ui, viewHeader: action.header || null}};
    case 'preset-bar': return {...state, ui: {...state.ui, presetBar: action.bar || null}};
    case 'preset-rename': return {...state, ui: {...state.ui, presetRename: action.rename || null}};
    case 'preset-list': return {...state, ui: {...state.ui, presetList: action.list || null}};
    case 'preset-list-open': return {...state, ui: {...state.ui, presetListOpen: !!action.open}};
    case 'app-menu': return {...state, ui: {...state.ui, appMenu: action.menu || null}};
    case 'transport': return {...state, ui: {...state.ui, transport: action.transport || null}};
    case 'preset-grid': return {...state, ui: {...state.ui, presetGrid: action.grid || null}};
    case 'preset-drawer': return {...state, ui: {...state.ui, presetDrawer: action.drawer || null}};
    case 'stage': return {...state, ui: {...state.ui, stage: action.stage || null}};
    default: return state;
  }
}

export function WorkbenchProvider({children}) {
  const bridge = useHostBridge();
  const [state, dispatch] = useReducer(reducer, initial);
  const onServerMessage = useCallback(message => dispatch({type: 'server-message', message}), []);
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
    startWorkbenchEngine(bridge, onServerMessage, dispatch, confirm, actions);
  }, [bridge, onServerMessage, dispatch, confirm, actions]);
  const overlayOpen = !!(state.ui.confirm || state.ui.leave || state.ui.picturePicker || state.ui.sticky);
  useEffect(() => { actions.setOverlayOpen?.(overlayOpen); }, [overlayOpen, actions]);
  useEffect(() => {
    if (!state.ui.toast) return undefined;
    const timer = setTimeout(() => dispatch({type: 'clear-toast'}), 6000);
    return () => clearTimeout(timer);
  }, [state.ui.toast]);
  const value = useMemo(() => ({
    ...state.server, server: state.server, ui: state.ui, dispatch, ask: bridge.ask,
    bridge, onServerMessage, confirm, answerConfirm, actions,
  }), [state, dispatch, bridge, onServerMessage, confirm, answerConfirm]);
  return <WorkbenchContext.Provider value={value}>{children}</WorkbenchContext.Provider>;
}

export function useWorkbench() {
  const value = useContext(WorkbenchContext);
  if (!value) throw new Error('useWorkbench must be used inside WorkbenchProvider');
  return value;
}

// For a view that is also mounted by the transitional runtime in its own React root. It still
// renders inside WorkbenchProvider in the normal app tree and falls back to props when it is not.
export function useOptionalWorkbench() {
  return useContext(WorkbenchContext);
}
