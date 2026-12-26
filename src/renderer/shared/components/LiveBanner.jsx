import { useEffect } from 'react';
import { useHostBridge } from '../host/useHostBridge.js';
import { liveStatusText, useLiveStatus } from '../host/useLiveStatus.js';

export default function LiveBanner({ fetcher, reload, intervalMs } = {}) {
  const bridge = useHostBridge();
  const {status} = useLiveStatus({receive: bridge.deliver, fetcher, reload, intervalMs});
  useEffect(() => {
    document.documentElement.classList.add('hx-live');
    return () => document.documentElement.classList.remove('hx-live');
  }, []);
  const offline = !!(status && !status.live);
  return (
    <div className="live-banner">
      <span className={'live-label' + (offline ? ' offline' : '')}>{liveStatusText(status)}</span>
    </div>
  );
}
