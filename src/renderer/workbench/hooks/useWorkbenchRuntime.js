import { useEffect, useRef } from 'react';
import { initWorkbench } from '../runtime.js';

// Starts the Workbench region runtime after React has mounted the shell. Host messages have
// already been queued by useHostBridge, so the preload's boot messages are never missed.
export function useWorkbenchRuntime(bridge, onMessage, dispatch, confirm, actions) {
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    initWorkbench(bridge, onMessage, dispatch, confirm, actions);
  }, [bridge, onMessage, dispatch, confirm, actions]);
}
