'use strict';

// Exercises the shared live-status poller without a DOM or React: after /api/live says the unit
// changed it must read /api/boot and hand every message to the page's receiver.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

(async () => {
  const modulePath = path.resolve(__dirname, '../../../src/renderer/shared/host/useLiveStatus.js');
  const {createLivePoller} = await import(pathToFileURL(modulePath).href);
  const requests = [], received = [], states = [];
  let status = {live: true, model: 'Helix Floor', setlist: 0, preset: 0, name: 'Test Preset',
    modified: false, changed: false};
  const boot = [{type: 'state', state: {preset: {setlist: 0, number: 1, name: 'Second Preset'}}}];
  const fetcher = async url => {
    requests.push(url);
    if (url === '/api/live') return {ok: true, json: async () => status};
    if (url === '/api/boot') return {ok: true, json: async () => boot};
    throw new Error(url);
  };
  let tick;
  const poller = createLivePoller({
    receive: message => received.push(message), fetcher, onStatus: next => states.push(next),
    setIntervalImpl: callback => { tick = callback; return 1; }, clearIntervalImpl: () => {},
  });
  const flush = async () => {
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
  };
  poller.start();
  await flush();
  assert.deepEqual(requests, ['/api/live']);
  assert.deepEqual(received, []);

  status = {...status, preset: 1, name: 'Second Preset', changed: true};
  tick();
  await flush();
  assert.deepEqual(requests, ['/api/live', '/api/live', '/api/boot']);
  assert.deepEqual(received, boot);
  assert.match(states[states.length - 1].name, /Second Preset/);

  status = {...status, changed: false};
  const before = requests.length;
  tick();
  await flush();
  assert.deepEqual(requests.slice(before), ['/api/live']);
  poller.stop();
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
