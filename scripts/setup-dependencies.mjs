#!/usr/bin/env node
// Install both halves of a checkout from the repository root:
//
//   npm install          (the root postinstall runs this script)
//   npm run setup        (same thing, explicitly)
//   npm run install:frontend / npm run install:backend   (one half)
//
// The frontend's npm packages go to frontend/node_modules. The backend's development requirements go into a root
// .venv, which is the first project virtual environment frontend/src/paths.js looks for.

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = path.join(ROOT, 'frontend');
const REQUIREMENTS = path.join(ROOT, 'backend', 'requirements-dev.txt');
const VENV = path.join(ROOT, '.venv');
const USAGE = 'Usage: node scripts/setup-dependencies.mjs [--frontend-only | --backend-only]';

const flags = new Set(process.argv.slice(2));
const known = new Set(['--frontend-only', '--backend-only', '--help', '-h']);
const unknown = [...flags].filter((flag) => !known.has(flag));
if (unknown.length > 0) {
  console.error(`Unknown option: ${unknown.join(', ')}\n${USAGE}`);
  process.exit(2);
}
if (flags.has('--help') || flags.has('-h')) {
  console.log(USAGE);
  process.exit(0);
}
if (flags.has('--frontend-only') && flags.has('--backend-only')) {
  console.error(`--frontend-only and --backend-only cannot be combined.\n${USAGE}`);
  process.exit(2);
}

const installFrontend = !flags.has('--backend-only');
const installBackend = !flags.has('--frontend-only');

function run(command, args, options = {}) {
  console.log(`> ${[command, ...args].join(' ')}`);
  const result = spawnSync(command, args, { cwd: ROOT, stdio: 'inherit', ...options });
  if (result.error) {
    console.error(`Could not run ${command}: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function installFrontendDependencies() {
  // When npm started this script, npm_execpath is npm's own JS entry point: running it with the current Node works on
  // every platform and does not depend on a shell finding npm.cmd on Windows. Running the script directly with Node
  // falls back to the npm executable.
  const npmEntry = process.env.npm_execpath;
  const npmArgs = ['install', '--no-audit', '--no-fund'];
  if (npmEntry) {
    run(process.execPath, [npmEntry, ...npmArgs], { cwd: FRONTEND });
  } else if (process.platform === 'win32') {
    run('npm.cmd', npmArgs, { cwd: FRONTEND, shell: true });
  } else {
    run('npm', npmArgs, { cwd: FRONTEND });
  }
}

function venvPython() {
  return process.platform === 'win32'
    ? path.join(VENV, 'Scripts', 'python.exe')
    : path.join(VENV, 'bin', 'python');
}

function ensureVenv() {
  if (existsSync(venvPython())) return;

  const candidates = process.platform === 'win32'
    ? [{ command: 'py', prefix: ['-3'] }, { command: 'python', prefix: [] }, { command: 'python3', prefix: [] }]
    : [{ command: 'python3', prefix: [] }, { command: 'python', prefix: [] }];
  for (const candidate of candidates) {
    console.log(`> ${[candidate.command, ...candidate.prefix, '-m', 'venv', '.venv'].join(' ')}`);
    const result = spawnSync(candidate.command, [...candidate.prefix, '-m', 'venv', VENV], {
      cwd: ROOT,
      stdio: 'inherit',
    });
    if (!result.error && result.status === 0 && existsSync(venvPython())) return;
  }
  console.error('Could not create the root .venv. Install Python 3.10 or newer (with the venv module) and retry.');
  process.exit(1);
}

function installBackendDependencies() {
  ensureVenv();
  run(venvPython(), ['-m', 'pip', 'install', '--disable-pip-version-check', '-r', REQUIREMENTS], { cwd: ROOT });
}

if (installFrontend) installFrontendDependencies();
if (installBackend) installBackendDependencies();
console.log('Dependencies are ready.');
