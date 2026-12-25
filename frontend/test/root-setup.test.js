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
  assert.equal(manifest.version, frontendManifest.version);
  for (const lock of ['package-lock.json', path.join('frontend', 'package-lock.json')]) {
    assert.equal(JSON.parse(fs.readFileSync(path.join(ROOT, lock), 'utf8')).version, manifest.version);
  }
  assert.equal(manifest.scripts.setup, 'node scripts/setup-dependencies.mjs');
  assert.equal(manifest.scripts.postinstall, 'node scripts/setup-dependencies.mjs');
  assert.equal(manifest.scripts['install:frontend'], 'node scripts/setup-dependencies.mjs --frontend-only');
  assert.equal(manifest.scripts['install:backend'], 'node scripts/setup-dependencies.mjs --backend-only');
});

test('both manifests and lockfiles use electron-builder\'s valid lowercase package name', () => {
  assert.equal(manifest.name, 'hx-unbound-electron');
  assert.equal(frontendManifest.name, 'hx-unbound-electron');
  for (const file of ['package-lock.json', path.join('frontend', 'package-lock.json')]) {
    const lock = JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
    assert.equal(lock.name, 'hx-unbound-electron', file);
    assert.equal(lock.packages[''].name, 'hx-unbound-electron', file);
  }
});

test('root setup script installs the frontend with npm and backend requirements into the root .venv', () => {
  assert.match(setupScript, /const FRONTEND = path\.join\(ROOT, 'frontend'\)/);
  assert.match(setupScript, /'npm'|'npm\.cmd'/);
  assert.doesNotMatch(setupScript, /--workspace/);
  assert.match(setupScript, /requirements-dev\.txt/);
  assert.match(setupScript, /'-m', 'pip', 'install'/);
  assert.match(setupScript, /VENV = path\.join\(ROOT, '\.venv'\)/);
});

test('the build scripts and build config live at the repository root', () => {
  for (const name of ['after-pack.js', 'build-macos.sh', 'build-windows.py', 'bundle-backend.py']) {
    assert.ok(fs.existsSync(path.join(ROOT, 'scripts', name)), name);
  }
  assert.equal(fs.existsSync(path.join(FRONTEND, 'scripts')), false);
  assert.equal(frontendManifest.build, undefined);
  assert.deepEqual(Object.keys(frontendManifest.scripts).sort(), ['build', 'devtools', 'start', 'test']);
  assert.match(frontendManifest.scripts.start, /npm run build && electron \./);
  assert.ok(fs.existsSync(path.join(FRONTEND, 'package-lock.json')));

  const builderConfig = require(path.join(ROOT, 'electron-builder.config.cjs'));
  assert.equal(builderConfig.appId, 'com.hxeditunbound.desktop');
  assert.equal(typeof builderConfig.afterPack, 'function');
  assert.deepEqual(builderConfig.extraResources, [{ from: 'build/backend', to: 'backend' }, { from: 'build/renderer', to: 'renderer' }]);
  assert.deepEqual(builderConfig.asarUnpack, ['src/renderer/**/*']);
  assert.ok(builderConfig.files.includes('!src/renderer/legacy/**/*'));
  assert.equal(builderConfig.directories.buildResources, 'resources');
  assert.equal(builderConfig.mac.icon, 'resources/icon.icns');
  assert.equal(builderConfig.win.icon, 'resources/icon.ico');
  assert.equal(manifest.build.appId, builderConfig.appId);
});
