# hxconv

A small Rust helper around the MIT-licensed [`hx-catalog`](https://crates.io/crates/hx-catalog) crate. It exports a
live `l6-helix` blob as an HX Edit `.hlx` preset and turns an `.hlx` into a live edit plan.

```text
hxconv export <blob> <out.hlx> <preset name> <HX Edit resources dir>
hxconv plan <in.hlx> <template-blob> <out.json> <HX Edit resources dir>
```

`../scripts/build-hxconv.py` builds the release binary and copies it to `backend/bin/hxconv` (ignored); the packaged
build does the same through `backend`'s `bundle-backend.py`, which requires Rust/cargo on the build machine.

`plan` reads the file against the target template's chain layout and lists each block's model, paired cab, enabled
state and typed parameter values; the Workbench applies those as ordinary model/parameter/bypass edits. There is no
blob-import mode: hx-catalog says its rebuilt documents are not accepted by the pedal (verified: the Floor reads one
back empty). The plan covers the chain; a paired cab's own settings and trailing unnamed values stay at the unit's
defaults and are reported. Export adds the `L6Preset` envelope and Helix Floor device fields. `.hls`/`.hlb`
containers are not handled by this helper.
