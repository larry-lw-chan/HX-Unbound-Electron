'use strict';

// The Workbench window's preload: it is the page's host, exposed to the page as window.hxWebview.

const { contextBridge, ipcRenderer } = require('electron');
const { createBridge } = require('./bridge');
const { IPC_CHANNELS } = require('../shared/ipc');

const bridge = createBridge({
  baseUrl: window.location.origin,
  invoke: (channel, payload) => ipcRenderer.invoke(channel, payload),
});

// Results of the app's own menus and dialogs (File > Import NAM Captures..., Workbench > Tuner, ...) go to the page
// as if its host had sent them.
ipcRenderer.on(IPC_CHANNELS.messages, (_event, messages) => bridge.deliver(messages));

// Menu actions that belong to the page (Workbench > Tuner, Next Preset, Reload From Helix Floor) stay in the page's
// own host protocol instead of main-process script injection.
ipcRenderer.on(IPC_CHANNELS.action, (_event, action) => {
  if (action === 'tuner') {
    const button = document.getElementById('tuner');
    if (button) button.click();
  } else if (action === 'nextPreset') {
    bridge.webview.postMessage(JSON.stringify({ name: 'preset', value: 'next' }));
  } else if (action === 'reloadFloor') {
    bridge.webview.postMessage(JSON.stringify({ name: 'reload' }));
  }
});

// The page's script runs in the main world; the host object crosses the isolation boundary through contextBridge.
contextBridge.exposeInMainWorld('hxWebview', {
  addEventListener(type, callback) { bridge.webview.addEventListener(type, callback); },
  removeEventListener(type, callback) { bridge.webview.removeEventListener(type, callback); },
  postMessage(raw) { bridge.webview.postMessage(raw); },
});

// The page's Save button (top bar) writes nothing to the Floor offline: in the app it exports the preset as JSON, as
// File > Export Preset JSON... does (the same key, Cmd/Ctrl+S, is the menu's).
document.addEventListener('click', event => {
  const target = event.target;
  const button = target && typeof target.closest === 'function' ? target.closest('#save') : null;
  if (!button) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  ipcRenderer.invoke(IPC_CHANNELS.savePreset)
    .then(messages => { if (messages) bridge.deliver(messages); })
    .catch(error => bridge.deliver([{ type: 'notice', text: `The preset could not be exported: ${error.message}` }]));
}, true);

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => bridge.boot());
else bridge.boot();
