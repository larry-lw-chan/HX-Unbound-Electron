// The page's only connection to the preload host. One bridge owns the window.hxWebview
// listener and holds messages until the current page has registered its receiver.

import { createContext, createElement, useContext, useEffect, useState } from 'react';

const HostBridgeContext = createContext(null);

export function createHostBridge(host = (typeof window !== 'undefined' ? window.hxWebview : null)) {
  let receiver = null;
  let connected = false;
  let listener = null;
  const queue = [];

  const deliver = message => {
    if (typeof receiver === 'function') receiver(message);
    else queue.push(message);
  };
  const setReceiver = next => {
    receiver = typeof next === 'function' ? next : null;
    if (receiver) {
      const pending = queue.splice(0);
      for (const message of pending) receiver(message);
    }
    return () => { if (receiver === next) receiver = null; };
  };
  const ask = (name, value) => {
    if (host && typeof host.postMessage === 'function') {
      host.postMessage(JSON.stringify({name, value: value ?? null}));
    }
  };
  const connect = () => {
    if (connected || !host || typeof host.addEventListener !== 'function') return;
    connected = true;
    listener = event => deliver(event && event.data !== undefined ? event.data : event);
    host.addEventListener('message', listener);
  };
  const disconnect = () => {
    if (!connected) return;
    connected = false;
    if (host && typeof host.removeEventListener === 'function' && listener) host.removeEventListener('message', listener);
    listener = null;
  };

  return {ask, deliver, setReceiver, connect, disconnect};
}

export function HostBridgeProvider({bridge, children}) {
  const [fallback] = useState(() => bridge || createHostBridge());
  const value = bridge || fallback;
  // The app connects early during startup so the preload's boot messages are not missed. This
  // effect is the owning lifecycle in a normally mounted React tree (and tears the listener down).
  useEffect(() => {
    value.connect();
    return () => value.disconnect();
  }, [value]);
  return createElement(HostBridgeContext.Provider, {value}, children);
}

export function useHostBridge() {
  const bridge = useContext(HostBridgeContext);
  if (!bridge) throw new Error('useHostBridge must be used inside HostBridgeProvider');
  return bridge;
}

// For a component that may also be mounted by the transitional imperative page code, which can
// pass the bridge's ask function directly. The app's real tree always has the provider.
export function useOptionalHostBridge() {
  return useContext(HostBridgeContext);
}
