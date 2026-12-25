'use strict';

// Electron IPC for the Workbench window and the TONE3000 key window. The window/library getters are read for each
// message because main.js creates and replaces those objects after the handlers are registered.

const { IPC_CHANNELS } = require('../../shared/ipc');
const { notice } = require('../services/library');

function isSender(window, event) {
  return !!window && !window.isDestroyed() && event.sender === window.webContents;
}

function sendMessages(window, messages) {
  if (window && !window.isDestroyed() && Array.isArray(messages) && messages.length) {
    window.webContents.send(IPC_CHANNELS.messages, messages);
  }
  return messages;
}

function sendPageAction(window, name) {
  if (!window || window.isDestroyed()) return Promise.resolve();
  window.webContents.send(IPC_CHANNELS.action, name);
  return Promise.resolve();
}

function registerIpc({ ipcMain, getMainWindow, getKeyWindow, getLibrary, live }) {
  const fromWorkbench = event => isSender(getMainWindow(), event);
  const fromKeyWindow = event => isSender(getKeyWindow(), event);

  ipcMain.handle(IPC_CHANNELS.choose, (event, choice) => {
    if (!fromWorkbench(event)) return [];
    return getLibrary().choose(choice).catch(error => notice(error.message));
  });
  ipcMain.handle(IPC_CHANNELS.savePreset, event => {
    if (!fromWorkbench(event)) return [];
    return getLibrary().exportPreset().catch(error => notice(error.message));
  });
  ipcMain.handle(IPC_CHANNELS.keyStatus, event => (
    fromKeyWindow(event) ? { file: live.keyFile(), saved: live.keySaved() } : null
  ));
  ipcMain.handle(IPC_CHANNELS.keySave, (event, value) => {
    if (!fromKeyWindow(event)) return { ok: false, error: 'Not allowed.' };
    const text = typeof value === 'string' ? value.trim() : '';
    if (!live.validKey(text)) {
      return { ok: false, error: 'Enter a Publishable Key beginning with t3k_pub_ (never a Secret Key).' };
    }
    try {
      live.writeKey(text);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });
  ipcMain.handle(IPC_CHANNELS.keyRemove, event => {
    if (!fromKeyWindow(event)) return { ok: false, error: 'Not allowed.' };
    live.removeKey();
    return { ok: true };
  });
  ipcMain.handle(IPC_CHANNELS.keyClose, event => {
    const keyWindow = getKeyWindow();
    if (fromKeyWindow(event) && keyWindow) keyWindow.close();
    return true;
  });
}

module.exports = { isSender, registerIpc, sendMessages, sendPageAction };
