import { copyFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const frontend = path.dirname(fileURLToPath(import.meta.url));
const renderer = path.join(frontend, 'src', 'renderer');
const outDir = path.join(frontend, 'build', 'renderer');

// These stay classic scripts: the React pages load them before the module bundle and their page-level functions are
// part of the existing controller contract (workbench_layout, pane_controls, FloorPacks and the two boot-time helpers).
const CLASSIC_SCRIPTS = ['pane_controls.js', 'workbench_layout.js', 'floor_packs.js', 'demo-helpers.js', 'live-banner.js'];

function classicScripts() {
  return {
    name: 'hx-classic-scripts',
    closeBundle() {
      mkdirSync(outDir, { recursive: true });
      for (const name of CLASSIC_SCRIPTS) copyFileSync(path.join(renderer, name), path.join(outDir, name));
    },
  };
}

export default defineConfig({
  root: renderer,
  base: './',
  publicDir: false,
  plugins: [react(), classicScripts()],
  build: {
    outDir,
    emptyOutDir: true,
    assetsDir: 'static',
    sourcemap: false,
    target: 'chrome140',
    rollupOptions: {
      input: {
        workbench: path.join(renderer, 'workbench.html'),
        focus_view: path.join(renderer, 'focus_view.html'),
      },
    },
  },
});
