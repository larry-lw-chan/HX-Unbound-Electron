'use strict';

// The desktop app's log goes to its data folder first and is then mirrored to the terminal. The terminal's stdout
// can be a pipe that has already closed (for example when the launching shell or script exits, or during a
// relaunch), so mirroring is best effort: it must neither throw an uncaught EPIPE nor prevent later file logging.

const fs = require('node:fs');
const path = require('node:path');

function createDesktopLog({ file, stream = process.stdout, now = () => new Date() } = {}) {
  let mirror = !!stream && typeof stream.write === 'function' && !stream.destroyed && !stream.writableEnded;
  const stopMirror = () => { mirror = false; };
  if (stream && typeof stream.on === 'function') stream.on('error', stopMirror);

  return function log(line) {
    const text = `[${now().toISOString()}] ${line}`;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.appendFileSync(file, `${text}\n`);
    } catch (error) {
      /* logging must never stop the app, even when the data folder is not writable */
    }
    if (mirror) {
      try {
        stream.write(`${text}\n`, error => { if (error) stopMirror(); });
      } catch (error) {
        stopMirror();
      }
    }
    return text;
  };
}

module.exports = { createDesktopLog };
