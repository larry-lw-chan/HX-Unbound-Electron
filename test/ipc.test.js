'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { IPC_CHANNELS } = require('../src/shared/ipc');
const { registerIpc, sendMessages, sendPageAction } = require('../src/main/ipc');

test('main IPC handlers accept only their window and use the current library and key state', async () => {
  const handlers = new Map();
  const mainSent = [];
  const keySent = [];
  const writes = [];
  let keyClosed = 0;
  let library = null;
  const mainWindow = {
    isDestroyed: () => false,
    webContents: { send: (...args) => mainSent.push(args) },
  };
  const keyWindow = {
    isDestroyed: () => false,
    webContents: { send: (...args) => keySent.push(args) },
    close: () => { keyClosed += 1; },
  };
  const live = {
    keyFile: () => '/tmp/hx-tone-key',
    keySaved: () => true,
    validKey: value => typeof value === 'string' && value.startsWith('t3k_pub_') && !/\s/.test(value),
    writeKey: value => writes.push(value),
    removeKey: () => { writes.push('removed'); },
  };

  registerIpc({
    ipcMain: { handle: (channel, handler) => handlers.set(channel, handler) },
    getMainWindow: () => mainWindow,
    getKeyWindow: () => keyWindow,
    getLibrary: () => library,
    live,
  });

  assert.deepEqual([...handlers.keys()].sort(), [
    IPC_CHANNELS.choose, IPC_CHANNELS.savePreset, IPC_CHANNELS.keyStatus, IPC_CHANNELS.keySave,
    IPC_CHANNELS.keyRemove, IPC_CHANNELS.keyClose,
  ].sort());

  // The main-window handlers reject the key window, and only look up the library when the request is allowed.
  assert.deepEqual(await handlers.get(IPC_CHANNELS.choose)({ sender: keyWindow.webContents }, { kind: 'nam' }), []);
  assert.deepEqual(await handlers.get(IPC_CHANNELS.savePreset)({ sender: keyWindow.webContents }), []);
  library = {
    choose: async choice => [{ type: 'state', choice }],
    exportPreset: async () => [{ type: 'notice', text: 'exported' }],
  };
  assert.deepEqual(
    await handlers.get(IPC_CHANNELS.choose)({ sender: mainWindow.webContents }, { kind: 'nam' }),
    [{ type: 'state', choice: { kind: 'nam' } }],
  );
  assert.deepEqual(
    await handlers.get(IPC_CHANNELS.savePreset)({ sender: mainWindow.webContents }),
    [{ type: 'notice', text: 'exported' }],
  );
  library.choose = async () => { throw new Error('no dialog'); };
  assert.deepEqual(
    await handlers.get(IPC_CHANNELS.choose)({ sender: mainWindow.webContents }, {}),
    [{ type: 'notice', text: 'no dialog' }],
  );

  // The key window handlers have their own sender guard and read the current key state.
  assert.equal(handlers.get(IPC_CHANNELS.keyStatus)({ sender: mainWindow.webContents }), null);
  assert.deepEqual(handlers.get(IPC_CHANNELS.keyStatus)({ sender: keyWindow.webContents }),
    { file: '/tmp/hx-tone-key', saved: true });
  assert.equal(handlers.get(IPC_CHANNELS.keySave)({ sender: mainWindow.webContents }, 't3k_pub_ok').ok, false);
  assert.equal(handlers.get(IPC_CHANNELS.keySave)({ sender: keyWindow.webContents }, 'bad').ok, false);
  assert.equal(handlers.get(IPC_CHANNELS.keySave)({ sender: keyWindow.webContents }, 't3k_pub_ok').ok, true);
  assert.deepEqual(writes, ['t3k_pub_ok']);
  assert.equal(handlers.get(IPC_CHANNELS.keyRemove)({ sender: mainWindow.webContents }).ok, false);
  assert.equal(handlers.get(IPC_CHANNELS.keyRemove)({ sender: keyWindow.webContents }).ok, true);
  assert.equal(handlers.get(IPC_CHANNELS.keyClose)({ sender: mainWindow.webContents }), true);
  assert.equal(keyClosed, 0);
  assert.equal(handlers.get(IPC_CHANNELS.keyClose)({ sender: keyWindow.webContents }), true);
  assert.equal(keyClosed, 1);

  // Window messages and page actions go to the current main window and keep their return values.
  const messages = [{ type: 'notice', text: 'hello' }];
  assert.deepEqual(sendMessages(mainWindow, messages), messages);
  assert.deepEqual(mainSent.at(-1), [IPC_CHANNELS.messages, messages]);
  await sendPageAction(mainWindow, 'tuner');
  assert.deepEqual(mainSent.at(-1), [IPC_CHANNELS.action, 'tuner']);
  assert.deepEqual(sendMessages(null, messages), messages);
  await sendPageAction(null, 'tuner');
});
