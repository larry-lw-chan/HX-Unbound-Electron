import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const root = path.dirname(fileURLToPath(import.meta.url));
const renderer = path.join(root, 'src', 'renderer');
const outDir = path.join(root, 'build', 'renderer');

export default defineConfig({
  root: renderer,
  base: './',
  publicDir: false,
  plugins: [react()],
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
