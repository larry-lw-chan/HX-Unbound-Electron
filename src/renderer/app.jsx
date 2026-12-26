import { createRoot } from 'react-dom/client';
import FocusPage from './focus/FocusPage.jsx';
import WorkbenchPage from './workbench/WorkbenchPage.jsx';
import { createHostBridge, HostBridgeProvider } from './shared/host/useHostBridge.js';
import LiveBanner from './shared/components/LiveBanner.jsx';

// Each HTML shell names its page so one React entry can mount either tree. The bridge is connected before the
// preload's DOMContentLoaded boot message can arrive, and keeps messages until the page registers its receiver.
const Page = document.body.dataset.page === 'focus' ? FocusPage : WorkbenchPage;
const boot = window.__HX_BOOT__ || {};
const bridge = createHostBridge();
bridge.connect();
const root = createRoot(document.getElementById('app'));
root.render(
  <HostBridgeProvider bridge={bridge}>
    {boot.live ? <LiveBanner /> : null}
    <Page />
  </HostBridgeProvider>,
);
