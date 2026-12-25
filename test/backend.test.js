'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');

const { Backend, HANDOVER_LINE, parseReadyLine } = require('../src/main/services/backend');

const FAKE_SERVER = `
process.stdout.write('HX_EDIT_UNBOUND_READY {"url":"http://127.0.0.1:65535/","port":65535}\\n');
process.stdin.resume();
process.stdin.on('end', () => process.exit(0));
`;

test('parseReadyLine reads the backend ready line and nothing else', () => {
  assert.deepEqual(
    parseReadyLine('HX_EDIT_UNBOUND_READY {"url":"http://127.0.0.1:1234/","port":1234}'),
    { url: 'http://127.0.0.1:1234/', port: 1234 },
  );
  assert.deepEqual(
    parseReadyLine('HX_EDIT_UNBOUND_READY {"url":"http://127.0.0.1:1234/","port":1234,"boot":{"demo":false,"live":true}}'),
    { url: 'http://127.0.0.1:1234/', port: 1234, boot: { demo: false, live: true } },
  );
  assert.equal(parseReadyLine('Workbench demo: http://127.0.0.1:1234/'), null);
  assert.equal(parseReadyLine('HX_EDIT_UNBOUND_READY {oops'), null);
  assert.equal(parseReadyLine('HX_EDIT_UNBOUND_READY {"url":"x"}'), null);
  assert.equal(parseReadyLine(undefined), null);
});

test('Backend reports the Floor handover line so the app can quit', async () => {
  const script = `
process.stdout.write('HX_EDIT_UNBOUND_READY {"url":"http://127.0.0.1:65535/","port":65535}\\n');
setTimeout(() => process.stdout.write(${JSON.stringify(HANDOVER_LINE)} + '\\n'), 50);
process.stdin.resume();
process.stdin.on('end', () => process.exit(0));
`;
  const backend = new Backend({ command: process.execPath, args: ['-e', script], cwd: os.tmpdir() });
  let handed;
  const handover = new Promise(resolve => { handed = resolve; });
  backend.once('handover', handed);
  await backend.start({ timeoutMs: 15000 });
  await Promise.race([handover, new Promise((_, reject) => setTimeout(() => reject(new Error('no handover line')), 5000))]);
  await backend.stop({ graceMs: 1000 });
});

test('Backend starts, reports its url, and stops when its stdin closes', async () => {
  const backend = new Backend({ command: process.execPath, args: ['-e', FAKE_SERVER], cwd: os.tmpdir() });
  const ready = await backend.start({ timeoutMs: 15000 });
  assert.equal(ready.url, 'http://127.0.0.1:65535/');
  assert.equal(ready.port, 65535);
  await backend.stop({ graceMs: 1000 });
  assert.equal(backend.child, null);
  assert.equal(backend.url, null);
});

test('Backend rejects with what the process printed when it stops before ready', async () => {
  const backend = new Backend({
    command: process.execPath,
    args: ['-e', "console.error('HX Edit resources were not found'); process.exit(3);"],
    cwd: os.tmpdir(),
  });
  await assert.rejects(backend.start({ timeoutMs: 15000 }), error => error.message.includes('HX Edit resources were not found'));
});

test('Backend emits its log lines to the app', async () => {
  const backend = new Backend({
    command: process.execPath,
    args: ['-e', "console.log('hello from the backend');" + FAKE_SERVER],
    cwd: os.tmpdir(),
  });
  const lines = [];
  backend.on('log', line => lines.push(line));
  await backend.start({ timeoutMs: 15000 });
  await backend.stop({ graceMs: 1000 });
  assert.ok(lines.some(line => line.includes('hello from the backend')));
});

test('Backend reads the ready line when stdout closes without a trailing newline', async () => {
  const backend = new Backend({
    command: process.execPath,
    args: ['-e', "process.stdout.write('HX_EDIT_UNBOUND_READY {\"url\":\"http://127.0.0.1:65535/\",\"port\":65535}')"],
    cwd: os.tmpdir(),
  });
  const ready = await backend.start({ timeoutMs: 15000 });
  assert.equal(ready.url, 'http://127.0.0.1:65535/');
  assert.equal(ready.port, 65535);
});
