'use strict';

// The Workbench renderer served inside the Electron window at hxapp://app/. The Python backend supplies the JSON API
// and its HX Edit/art assets; the renderer HTML, scripts, styles and pictures come from the app's own src/renderer.

const fs = require('node:fs/promises');
const path = require('node:path');

const APP_SCHEME = 'hxapp';
const APP_HOST = 'app';
const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;
const CSP = "default-src 'self' data:; connect-src 'self'; img-src 'self' data: blob:; media-src 'none'; object-src 'none'; frame-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self' data:";
const TYPES = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.csv', 'text/csv; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.gif', 'image/gif'],
  ['.ico', 'image/x-icon'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
  ['.ttf', 'font/ttf'],
  ['.otf', 'font/otf'],
]);

const notFound = () => new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

function pageFile(pathname) {
  if (pathname === '/' || pathname === '/workbench.html') return 'workbench.html';
  if (pathname === '/focus' || pathname === '/focus_view.html') return 'focus_view.html';
  return pathname.replace(/^\/+/, '');
}

function rendererFile(root, relative) {
  let decoded;
  try {
    decoded = decodeURIComponent(relative);
  } catch (error) {
    return null;
  }
  if (!decoded || decoded.includes('\0')) return null;
  const file = path.resolve(root, decoded);
  const inside = path.relative(root, file);
  return inside && inside !== '..' && !inside.startsWith(`..${path.sep}`) && !path.isAbsolute(inside) ? file : null;
}

/** Build the hxapp handler: local renderer files, the boot-config script and a narrow proxy to the local API. */
function createAppProtocol({ rendererRoot, backendUrl, bootConfig, fetchImpl = globalThis.fetch,
                              readFileImpl = fs.readFile } = {}) {
  const root = path.resolve(rendererRoot);
  const backend = new URL(backendUrl);

  const proxy = async request => {
    const incoming = new URL(request.url);
    const headers = new Headers(request.headers);
    headers.delete('host');
    const init = { method: request.method, headers };
    if (!['GET', 'HEAD'].includes(request.method)) init.body = await request.arrayBuffer();
    return fetchImpl(new URL(incoming.pathname + incoming.search, backend).href, init);
  };

  return async request => {
    try {
      const incoming = new URL(request.url);
      if (incoming.protocol !== `${APP_SCHEME}:` || incoming.hostname !== APP_HOST) return notFound();
      if (incoming.pathname === '/api/boot.js') {
        return new Response(`window.__HX_BOOT__ = ${JSON.stringify(bootConfig || {})};\n`, {
          headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store',
                     'Content-Security-Policy': CSP },
        });
      }
      if (incoming.pathname.startsWith('/api/') || incoming.pathname.startsWith('/assets/')) return proxy(request);
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
      }
      const file = rendererFile(root, pageFile(incoming.pathname));
      if (!file) return notFound();
      const body = await readFileImpl(file);
      return new Response(request.method === 'HEAD' ? null : body, {
        headers: { 'Content-Type': TYPES.get(path.extname(file).toLowerCase()) || 'application/octet-stream',
                   'Cache-Control': 'no-store', 'Content-Security-Policy': CSP },
      });
    } catch (error) {
      if (error && (error.code === 'ENOENT' || error.code === 'EISDIR')) return notFound();
      return new Response('Internal error', { status: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  };
}

module.exports = { APP_HOST, APP_ORIGIN, APP_SCHEME, CSP, createAppProtocol, pageFile, rendererFile };
