'use strict';

// The TONE3000 key window's preload (context isolated): the page only sees these four calls, and it never reads a saved
// key back — a saved key's value is never shown again once it is stored.

const { contextBridge, ipcRenderer } = require('electron');
const { IPC_CHANNELS } = require('../shared/ipc');

contextBridge.exposeInMainWorld('hxToneKey', {
  status: () => ipcRenderer.invoke(IPC_CHANNELS.keyStatus),
  save: value => ipcRenderer.invoke(IPC_CHANNELS.keySave, value),
  remove: () => ipcRenderer.invoke(IPC_CHANNELS.keyRemove),
  close: () => ipcRenderer.invoke(IPC_CHANNELS.keyClose),
});
