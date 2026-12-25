# hxconv

A small Rust helper around the MIT-licensed [`hx-catalog`](https://crates.io/crates/hx-catalog) crate. It converts an
HX Edit `.hlx` preset to the device's `l6-helix` edit-buffer blob and back for the live session.

```text
hxconv export <blob> <out.hlx> <preset name> <HX Edit resources dir>
hxconv import <in.hlx> <template-blob> <out.blob> <HX Edit resources dir>
```

`../scripts/build-hxconv.py` builds the release binary and copies it to `backend/bin/hxconv` (ignored); the packaged
build does the same through `backend`'s `bundle-backend.py`, which requires Rust/cargo on the build machine.

hx-catalog's importer converts the **chain**. Snapshot values, endpoints and controller assignments come from the live
template; the Workbench says so after an `.hlx` import. The import clears every block slot in the template before
writing the file's blocks. `hlx_convert.import_hlx` refuses a result when hxconv reports skipped fields, so a partial
chain never reaches the edit buffer. Export adds the `L6Preset` envelope and Helix Floor device fields. `.hls`/`.hlb`
containers are not handled by this helper.
