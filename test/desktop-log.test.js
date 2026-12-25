'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Writable } = require('node:stream');

const { createDesktopLog } = require('../src/main/services/desktop-log');

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'hx-desktop-log-'));
}

function fakeStream(write) {
  const stream = new Writable({ write });
  stream.writes = 0;
  return stream;
}

test('desktop log writes the file and mirrors a healthy terminal stream', () => {
  const file = path.join(tempDir(), 'logs', 'desktop.log');
  const chunks = [];
  const stream = fakeStream((chunk, encoding, callback) => {
    chunks.push(chunk.toString());
    callback();
  });
  const log = createDesktopLog({ file, stream, now: () => new Date('2026-01-02T03:04:05.000Z') });
  log('backend ready: http://127.0.0.1:1234/');
  assert.equal(chunks.join(''), '[2026-01-02T03:04:05.000Z] backend ready: http://127.0.0.1:1234/\n');
  assert.equal(fs.readFileSync(file, 'utf8'), chunks.join(''));
});

test('desktop log keeps writing the file after its terminal stream hits EPIPE', async () => {
  const file = path.join(tempDir(), 'logs', 'desktop.log');
  let writes = 0;
  const stream = fakeStream((chunk, encoding, callback) => {
    writes += 1;
    callback(Object.assign(new Error('write EPIPE'), { code: 'EPIPE' }));
  });
  const log = createDesktopLog({ file, stream, now: () => new Date('2026-01-02T03:04:05.000Z') });
  log('first line');
  await new Promise(resolve => setImmediate(resolve));
  log('second line');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(writes, 1, 'a broken terminal is not written to again');
  assert.equal(fs.readFileSync(file, 'utf8'), [
    '[2026-01-02T03:04:05.000Z] first line',
    '[2026-01-02T03:04:05.000Z] second line',
    '',
  ].join('\n'));
});

test('desktop log survives a terminal stream that throws synchronously', () => {
  const file = path.join(tempDir(), 'logs', 'desktop.log');
  let writes = 0;
  const stream = {
    on() {},
    write() {
      writes += 1;
      throw Object.assign(new Error('write EPIPE'), { code: 'EPIPE' });
    },
  };
  const log = createDesktopLog({ file, stream });
  log('first line');
  log('second line');
  assert.equal(writes, 1);
  assert.equal(fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).length, 2);
});

test('desktop log does not throw an uncaught EPIPE when its stdout pipe closes', async () => {
  const dir = tempDir();
  const file = path.join(dir, 'logs', 'desktop.log');
  const script = `
const { createDesktopLog } = require(${JSON.stringify(path.join(__dirname, '..', 'src', 'main', 'services', 'desktop-log.js'))});
const log = createDesktopLog({ file: ${JSON.stringify(file)} });
let count = 0;
const timer = setInterval(() => {
  log('line ' + (++count));
  if (count === 6) {
    clearInterval(timer);
    setTimeout(() => process.exit(0), 80);
  }
}, 40);
`;
  const child = spawn(process.execPath, ['-e', script], { stdio: ['ignore', 'pipe', 'pipe'] });
  let errors = '';
  child.stderr.on('data', chunk => { errors += chunk; });
  await new Promise((resolve, reject) => {
    let closed = false;
    child.stdout.once('data', () => {
      child.stdout.destroy();
      closed = true;
    });
    child.once('exit', (code, signal) => {
      if (!closed) reject(new Error('the child never wrote its first line'));
      else if (code !== 0) reject(new Error(`child exited ${code} ${signal || ''}: ${errors}`));
      else resolve(undefined);
    });
  });
  assert.equal(fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).length, 6);
});
