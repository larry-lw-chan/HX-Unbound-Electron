// The live banner's polling: /api/live says whether a Helix answers and what changed; when it
// changed, /api/boot is read again and every message goes back to the mounted page.

import { useEffect, useRef, useState } from 'react';

const readJson = response => {
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
};

export function liveStatusText(status) {
  if (!status) return 'HELIX · reading the edit buffer…';
  if (status.live) {
    return `LIVE · ${status.model || 'Helix'} · setlist ${(status.setlist || 0) + 1} preset ${(status.preset || 0) + 1}`
      + ` · ${status.name || '(unnamed)'}${status.modified ? ' · edited' : ''}`;
  }
  return `NOT CONNECTED${status.error ? ' · ' + status.error : ''}`;
}

// The polling state machine, without React, so Node can exercise the same request/order rules.
export function createLivePoller({
  receive, fetcher, reload, onStatus = () => {}, intervalMs = 5000,
  setIntervalImpl = setInterval, clearIntervalImpl = clearInterval,
}) {
  let loading = false, pending = false, refreshing = false, stopped = false, timer = null;
  const loadState = async () => {
    if (loading) { pending = true; return; }
    loading = true;
    try {
      const messages = await fetcher('/api/boot').then(readJson);
      for (const message of Array.isArray(messages) ? messages : []) receive(message);
    } catch (_) {
      if (reload) reload();
      else if (typeof window !== 'undefined' && window.location) window.location.reload();
    } finally {
      loading = false;
      if (pending) { pending = false; await loadState(); }
    }
  };

  const refresh = async () => {
    if (refreshing || stopped) return;
    refreshing = true;
    try {
      const next = await fetcher('/api/live').then(readJson);
      onStatus(next);
      if (next && next.live && next.changed) await loadState();
    } catch (_) {
      onStatus({live: false, error: 'the unit is not answering'});
    } finally {
      refreshing = false;
    }
  };

  return {
    refresh,
    loadState,
    start() {
      if (timer !== null) return;
      stopped = false;
      refresh();
      timer = setIntervalImpl(() => { if (!stopped) refresh(); }, intervalMs);
    },
    stop() {
      stopped = true;
      if (timer !== null) clearIntervalImpl(timer);
      timer = null;
    },
  };
}

export function useLiveStatus({receive, fetcher, reload, intervalMs = 5000}) {
  const [status, setStatus] = useState(null);
  const options = useRef({});
  options.current = {receive, fetcher, reload};

  useEffect(() => {
    const poller = createLivePoller({
      receive: message => options.current.receive?.(message),
      fetcher: (...args) => (options.current.fetcher || fetch)(...args),
      reload: () => options.current.reload?.(),
      onStatus: setStatus,
      intervalMs,
    });
    poller.start();
    return () => poller.stop();
  }, [intervalMs]);

  return {status};
}
