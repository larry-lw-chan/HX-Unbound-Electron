# Main-process workers

This folder is for Node `worker_threads` used by the Electron main process. There are none yet: the long-running
library/optimizer jobs run in Python worker threads in `lib/legacy/src`, and the Python backend supervisor is the
service in `../services/backend.js`.

Add worker entry points here when a main-process job needs off-thread CPU work.
