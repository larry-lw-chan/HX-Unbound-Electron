'use strict';

// Channel names shared by the Electron main process and its preload scripts. Keeping the contract in one place
// stops a rename from reaching only one side of the context-isolation boundary.

const IPC_CHANNELS = Object.freeze({
  messages: 'hx:messages',
  action: 'hx:action',
  choose: 'hx:choose',
  savePreset: 'hx:save-preset',
  keyStatus: 'hx:key-status',
  keySave: 'hx:key-save',
  keyRemove: 'hx:key-remove',
  keyClose: 'hx:key-close',
});

module.exports = { IPC_CHANNELS };
