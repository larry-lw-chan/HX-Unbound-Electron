import { createContext, useCallback, useContext, useEffect, useMemo, useReducer } from 'react';
import { useHostBridge } from '../shared/host/useHostBridge.js';

const FocusContext = createContext(null);

const initialState = {
  catalog: null, state: null, dsp: null, look: null, floor: null,
  picking: null, pickedKind: '', pickerQuery: '',
  lookOpen: false, lookTab: 'block', lookPart: 'scene', lookKind: null, lookFind: '',
  floorPreview: true, visible: !(typeof window !== 'undefined' && window.hxWebview),
  toast: '', toastId: 0,
};

function reducer(state, action) {
  switch (action.type) {
    case 'message': {
      const message = action.message;
      if (!message || typeof message !== 'object') return state;
      switch (message.type) {
        case 'catalog': return {...state, catalog: message.catalog};
        case 'state': return {...state, state: message.state};
        case 'dsp': return {...state, dsp: message.dsp};
        case 'look': return {...state, look: message.look};
        case 'floor': return {...state, floor: message.floor};
        case 'notice': return {...state, toast: String(message.text || ''), toastId: state.toastId + 1};
        case 'shown':
          return message.shown === true
            ? {...state, visible: true}
            : {...state, visible: false, picking: null, lookOpen: false, toast: '', toastId: state.toastId + 1};
        default: return state;
      }
    }
    case 'open-picker': return {...state, picking: action.kind, pickedKind: action.pickedKind, pickerQuery: ''};
    case 'close-picker': return state.picking ? {...state, picking: null} : state;
    case 'picker-kind': return {...state, pickedKind: action.kind, pickerQuery: ''};
    case 'picker-query': return {...state, pickerQuery: action.query};
    case 'open-look':
      return {...state, lookOpen: true, picking: null, lookTab: action.tab || 'preset', lookPart: 'scene',
        lookFind: '', lookKind: null};
    case 'close-look': return state.lookOpen ? {...state, lookOpen: false} : state;
    case 'look-tab': return {...state, lookTab: action.tab, lookKind: null};
    case 'look-part': return {...state, lookPart: action.part};
    case 'look-kind': return {...state, lookKind: action.kind};
    case 'look-find': return {...state, lookFind: action.text};
    case 'floor-preview': return {...state, floorPreview: action.on};
    case 'toast': return {...state, toast: String(action.text || ''), toastId: state.toastId + 1};
    case 'clear-toast': return state.toast ? {...state, toast: ''} : state;
    default: return state;
  }
}

export function FocusProvider({children}) {
  const bridge = useHostBridge();
  const [state, dispatch] = useReducer(reducer, initialState);
  const receive = useCallback(message => dispatch({type: 'message', message}), []);
  useEffect(() => bridge.setReceiver(receive), [bridge, receive]);
  useEffect(() => {
    if (!state.toast) return undefined;
    const timer = setTimeout(() => dispatch({type: 'clear-toast'}), 6000);
    return () => clearTimeout(timer);
  }, [state.toast, state.toastId]);
  const value = useMemo(() => ({...state, dispatch, ask: bridge.ask}), [state, bridge]);
  return <FocusContext.Provider value={value}>{children}</FocusContext.Provider>;
}

export function useFocus() {
  const value = useContext(FocusContext);
  if (!value) throw new Error('useFocus must be used inside FocusProvider');
  return value;
}
