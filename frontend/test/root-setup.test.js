'use strict';

// The repository root owns the setup command and the build scripts. Root `npm install` (postinstall) runs the
// frontend's npm install into frontend/node_modules and installs the backend's Python requirements into the root .venv.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const FRONTEND = path.join(ROOT, 'frontend');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const frontendManifest = JSON.parse(fs.readFileSync(path.join(FRONTEND, 'package.json'), 'utf8'));
const setupScript = fs.readFileSync(path.join(ROOT, 'scripts', 'setup-dependencies.mjs'), 'utf8');

test('root manifest wires one setup command', () => {
  assert.equal(manifest.workspaces, undefined);
  assert.equal(manifest.scripts.setup, 'node scripts/setup-dependencies.mjs');
  assert.equal(manifest.scripts.postinstall, 'node scripts/setup-dependencies.mjs');
  assert.equal(manifest.scripts['install:frontend'], 'node scripts/setup-dependencies.mjs --frontend-only');
  assert.equal(manifest.scripts['install:backend'], 'node scripts/setup-dependencies.mjs --backend-only');
});

test('root setup script installs the frontend with npm and backend requirements into the root .venv', () => {
  assert.match(setupScript, /const FRONTEND = path\.join\(ROOT, 'frontend'\)/);
  assert.match(setupScript, /'npm'|'npm\.cmd'/);
  assert.doesNotMatch(setupScript, /--workspace/);
  assert.match(setupScript, /requirements-dev\.txt/);
  assert.match(setupScript, /'-m', 'pip', 'install'/);
  assert.match(setupScript, /VENV = path\.join\(ROOT, '\.venv'\)/);
});

test('the build scripts live at the repository root and the frontend points at them', () => {
  for (const name of ['after-pack.js', 'build-macos.sh', 'build-windows.py', 'bundle-backend.py']) {
    assert.ok(fs.existsSync(path.join(ROOT, 'scripts', name)), name);
  }
  assert.equal(fs.existsSync(path.join(FRONTEND, 'scripts')), false);
  assert.equal(frontendManifest.build.afterPack, '../scripts/after-pack.js');
  assert.equal(frontendManifest.scripts['dist:mac'], 'bash ../scripts/build-macos.sh');
  assert.equal(frontendManifest.scripts['dist:win'], 'python ../scripts/build-windows.py');
  assert.equal(frontendManifest.scripts['bundle:backend'], 'python3 ../scripts/bundle-backend.py');
  assert.ok(fs.existsSync(path.join(FRONTEND, 'package-lock.json')));
});
