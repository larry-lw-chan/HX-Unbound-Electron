'use strict';

// Runs the live banner injected into the page against a tiny DOM/fetch stub: the first status says the unit changed,
// so the banner must load /api/boot and hand its messages to the page.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const banner = fs.readFileSync(0, 'utf8');

(async () => {
  const requests = [], received = [];
  const label = { className: 'live-label', textContent: '' };
  let ready, interval;
  let status = { live: true, model: 'Helix Floor', setlist: 0, preset: 0, name: 'Test Preset',
                 modified: false, changed: false };
  const boot = [{ type: 'state', state: { preset: { setlist: 0, number: 1, name: 'Second Preset' } } }];
  const classes = new Set();

  const document = {
    documentElement: { classList: { add: name => classes.add(name) } },
    querySelector: () => label,
    addEventListener: (name, callback) => { if (name === 'DOMContentLoaded') ready = callback; },
  };
  const window = { __HX_BOOT__: { live: true }, workbenchReceive: message => received.push(message) };
  const fetch = async url => {
    requests.push(url);
    if (url === '/api/live') return { ok: true, json: async () => status };
    if (url === '/api/boot') return { ok: true, json: async () => boot };
    throw new Error(url);
  };
  const setInterval = callback => { interval = callback; return 1; };
  vm.runInNewContext(banner, { window, document, fetch, setInterval, console });

  assert.equal(typeof ready, 'function');
  assert.ok(classes.has('hx-live'));
  ready();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(requests, ['/api/live']);
  assert.deepEqual(received, []);

  status = { ...status, preset: 1, name: 'Second Preset', changed: true };
  interval();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(requests, ['/api/live', '/api/live', '/api/boot']);
  assert.deepEqual(received, boot);
  assert.match(label.textContent, /Second Preset/);
  assert.equal(label.className, 'live-label');

  status = { ...status, changed: false };
  const before = requests.length;
  interval();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(requests.slice(before), ['/api/live']);

  // In the app's in-memory demo the banner is present in the HTML but must do nothing.
  let demoReady = true, demoRequests = 0;
  const demoDocument = {
    documentElement: { classList: { add() {} } },
    querySelector: () => label,
    addEventListener: (name, callback) => { if (name === 'DOMContentLoaded') demoReady = callback; },
  };
  vm.runInNewContext(banner, {
    window: { __HX_BOOT__: { demo: true, live: false } },
    document: demoDocument,
    fetch: async () => { demoRequests += 1; throw new Error('the demo must not poll'); },
    setInterval: () => { throw new Error('the demo must not start a poll'); },
    console,
  });
  assert.equal(demoReady, true);
  assert.equal(demoRequests, 0);
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
