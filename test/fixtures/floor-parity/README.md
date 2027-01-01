# Floor parity fixtures

Synthetic fixtures for the standalone feature-parity tests. No licensed standalone fixture is committed; each entry
lists the standalone test/docs whose behavior it mirrors so the oracle stays traceable.

| Fixture | Mirrors | Notes |
|---|---|---|
| `simulatedFloor.ts` | `standalone/tests/` (host areas), `FILES.md`, `STORE.md` | In-memory Floor with places, fingerprints, IRs, settings, favourites, captures, Command Center and Global EQ. Writes require the expected fingerprint and return a read-back. |
| `presets.ts` | `standalone/tests/test_hxfiles.py`, `standalone/tests/test_tone.py` | HX Edit-style preset documents and `.hxb` shells; shape only, no real preset data. |
| `../unit/fixtures/floor-parity-worker.mjs` | `standalone/tests/` host/worker seams | Minimal worker stub for the new parity operations. |

Behavioral expectations are taken from the standalone docs (`CONTRACT.md`, `FILES.md`, `STORE.md`, `AMP-SEND.md`,
`LIVE_LOOK.md`) and the standalone tests, not from the lead's summary. Where a behavior cannot be proven offline it is
marked as a manual check in `specs/001-standalone-feature-parity/quickstart.md`.

The oracle follows the spec's entities (`specs/001-standalone-feature-parity/data-model.md`): a place has a state and a
fingerprint (`length`, `saveCount`, `contentSum`); damaged bytes are never written; writes are only confirmed after a
fresh read-back.
