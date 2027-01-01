<!--
Sync Impact Report
===================
Version change: unratified template scaffold -> 1.0.0
Modified principles:
- I. Strict Process Boundaries
- II. Typed IPC, Transport, and Sidecar Contracts
- III. Hardware, Memory, and Model Governance
- IV. Pragmatic React and TypeScript
- V. Spec-First with Bounded Exploration
- VI. Verification Gate
Added sections:
- Technical Constraints (security defaults, process spawning, sidecar resolution)
- Development Workflow (spec-to-verification flow and review rules)
- Governance rules and versioning policy
Removed sections: None
Follow-up TODOs: None
-->

# HX Edit Unbound Constitution

This constitution governs the Electron + React + TypeScript application and its isolated Python PyTorch sidecar.
"MUST", "SHOULD", and "MAY" are normative terms.

## Core Principles

### I. Strict Process Boundaries

- HX Edit Unbound MUST maintain three separately owned layers. Electron Main owns OS and hardware access, window
  and process lifecycle, sidecar supervision, and privileged file paths. React Renderer owns UI and view state.
  Python Sidecar owns PyTorch/ML inference, training, and model conversion.
- React Renderer MUST NOT import Node.js, Electron, or filesystem APIs. It MUST reach privileged functionality only
  through narrow, typed methods exposed by a bundled preload script via `contextBridge`.
- The preload MUST expose a minimal, task-oriented surface. It MUST NOT expose generic `ipcRenderer` primitives or
  broad filesystem handles.
- Python Sidecar MUST NOT own UI state, general application business logic, or unrelated I/O. Work that is not
  required for ML execution or model handling MUST live outside Python.

**Rationale**: Explicit ownership makes privilege and failure domains visible, keeps the Renderer unprivileged, and
prevents the Python environment from becoming a second application backend.

### II. Typed IPC, Transport, and Sidecar Contracts

- Every Electron IPC channel (`ipcMain`/`ipcRenderer`) MUST have explicit shared TypeScript request, response, and
  event types, plus runtime validation at the privileged receiving boundary.
- Sidecar message types MUST come from one versioned schema source: Pydantic v2 models -> JSON Schema -> generated
  TypeScript types. Runtime validation MUST enforce that schema; generated types alone are not sufficient.
- Sidecar communication MUST use a local framed control channel (stdio JSONL or loopback socket/IPC) with
  `requestId`, `schemaVersion`, bounded queues, and explicit cancellation signals or tokens. It MUST NOT pass work
  through arbitrary shell strings.
- Large binary payloads (tensors, images, audio, checkpoints) MUST NOT be base64-encoded inside JSONL or Electron
  IPC. They MUST cross the boundary as managed temporary-file references, shared memory, or binary streams.
- Electron Main MUST own sidecar supervision: health checks, timeouts, crash recovery, exponential backoff, and
  cancellation. It MUST propagate cancellation to in-flight PyTorch jobs, clean up partial outputs and temporary
  artifacts before completion or failure, and keep the Renderer responsive. Sidecar `stderr` MUST be captured as
  structured logs correlated by `requestId`.

**Rationale**: Versioned, validated contracts prevent silent protocol drift, while explicit framing, cancellation,
and supervision prevent hung jobs and unbounded resource growth.

### III. Hardware, Memory, and Model Governance

- Supported compute devices and fallback order MUST be explicit: CUDA, ROCm, MPS -> CPU. Capability discovery MUST
  surface device capabilities and memory pressure to Main. Silent OOM crashes are not acceptable; allocation
  failures MUST return structured errors and clean up partial state.
- Every inference or training job and the overall session MUST enforce VRAM/RAM budgets, batch caps, and sequence
  caps before launch and during execution.
- Model and checkpoint loading MUST use pinned versions, integrity checks, and validated paths. Model caches,
  downloads, and eviction rules MUST live in an application-managed store outside the repository.

**Rationale**: Hardware limits are user-visible operational constraints. Detecting them early produces actionable
errors instead of process death or corrupted artifacts.

### IV. Pragmatic React and TypeScript

- TypeScript MUST compile with `strict: true`. Replacing strictness with unchecked casts or suppression comments is
  prohibited.
- `any` MUST be avoided except at untyped third-party boundaries, where it MUST be narrowed immediately.
- React components SHOULD be small and focused; reusable behavior belongs in custom hooks. Side effects, data
  access, and IPC subscriptions MUST be isolated in hooks or service modules rather than spread through
  presentational components.
- Implementation SHOULD follow idiomatic Electron and React patterns. A new abstraction, global state library, or
  cross-cutting design pattern MUST be justified by a concrete requirement that standard React state and hooks
  cannot satisfy.

**Rationale**: Strict typing, small components, and narrow services keep behavior testable and process boundaries
obvious; pragmatic patterns avoid ceremony that obscures the application's real architecture.

### V. Spec-First with Bounded Exploration

- Changes to core Main, Preload, IPC, Sidecar, or security/hardware-budget logic MUST have an approved spec and task
  breakdown before implementation. The spec MUST identify affected process boundaries, contract versions,
  device/memory implications, and acceptance checks.
- Loose prototyping ("vibe coding") is permitted only inside `/prototypes` or in work explicitly prefixed
  `[EXPLORE]`. Experimental code MUST NOT merge into core modules without an approved spec, and MUST be either
  removed or promoted through the normal spec process.

**Rationale**: Process boundaries and resource policies are security-sensitive and expensive to change later. A
specification gate protects them while still allowing inexpensive exploration.

### VI. Verification Gate

- Before marking any task complete, TypeScript compilation (`tsc --noEmit`), JS/TS linters, and relevant
  unit/integration tests MUST pass without errors. New warnings MUST be resolved rather than suppressed.
- For sidecar, schema, or hardware-budget changes, Python verification MUST also pass: `ruff`, `pyright` or `mypy`,
  schema/contract tests against golden fixtures, and a device-fallback/cancellation smoke check.
- Full Electron packaging and end-to-end installer smoke builds MUST be scoped to release or milestone work unless a
  task explicitly changes packaging, preload, or sidecar entrypoints; such a task MUST run them.
- Task completion evidence MUST record the commands run and their outcomes.

**Rationale**: The gate is the minimum proof that a change compiles, respects contracts, and behaves correctly at
the boundaries it modifies.

## Technical Constraints

- Every browser window MUST set `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, and an explicit
  `webSecurity` setting. These secure defaults apply in development and packaged builds alike; relaxations MUST be
  documented and approved as security exceptions.
- Process spawns MUST use validated executable paths and argument arrays. `shell: true` MUST NOT be used with
  untrusted, interpolated, or user-derived arguments.
- No code path may rely on a global system `python` on `PATH`. Electron Main MUST resolve the isolated sidecar
  environment and binary through a single locator used for both development and packaged builds.
- PyTorch and its ML runtime dependencies MUST remain confined to the isolated sidecar environment. Main and Renderer
  MUST NOT rely on ML packages being installed globally or in the user's default Python environment.

## Development Workflow

- Feature work MUST proceed through an approved spec and task breakdown, implementation, verification, and review.
  Plans MUST identify the process boundaries, IPC/schema versions, device and memory budgets, and verification
  commands affected by the work.
- Contract, fixture, test, and documentation changes MUST land with the implementation that requires them.
- Reviewers MUST check constitution compliance. A required deviation MUST be handled as an amendment or an explicit,
  time-bound exception, never as an undocumented precedent.

## Governance

This constitution supersedes conflicting local conventions and applies to application code, sidecar code, tests, build
scripts, and technical documentation. `AGENTS.md` provides repository-specific operating guidance and MUST remain
consistent with this document.

Amendments MUST be made by editing this file with a rationale, the affected principles or sections, and migration
impact. They require explicit approval from the project maintainer. Changes to process boundaries, security defaults,
the schema chain, hardware budgets, or verification gates MUST include updated tests and migration notes.

Versioning follows semantic versioning:

- **MAJOR**: an incompatible removal or redefinition of a principle or mandatory boundary, security rule, or gate.
- **MINOR**: a new principle or section, or a materially expanded mandatory requirement.
- **PATCH**: clarifications, wording changes, or non-semantic refinements.

Every spec, plan, task list, and code review MUST include a constitution-compliance check. Deviations MUST be
documented, approved by the maintainer, and limited in scope and duration with a tracked follow-up. Unapproved
deviations block completion. The Sync Impact Report is temporary review material and MUST be removed before an
amendment is committed.

**Version**: 1.0.0 | **Ratified**: 2026-12-28 | **Last Amended**: 2026-12-28

## Compliance check — spec 001-standalone-feature-parity (2027-01-01)

Final-diff review of the standalone feature parity work:

- **I. Strict Process Boundaries** — PASS. Main owns hardware/OS access and the embedded view; the React Renderer
  reaches it only through narrow preload methods (`hxApi.toneView` and the existing typed asks); the domain layer has
  no Electron, DOM or fs imports. The Python Floor tools are the pinned existing tool set, not a new backend.
- **II. Typed IPC, Transport and Contracts** — PASS. Every new channel (`hx:tone-view`) has shared request/response
  types, sender check and validation at the main boundary. Large binaries stay out of JSON (file references, the
  existing binary channels); the tone-view contract carries only strings, numbers and bounds.
- **III. Hardware, Memory and Model Governance** — PASS. Capability gating is explicit (`bridgePort`/`liveLook`,
  capture version-region capability, TONE3000 capability reasons); no new training or memory path was added.
- **IV. Pragmatic React and TypeScript** — PASS. Strict TypeScript, no new `any`, small components with the shape
  audit green (≤350/250 code lines, ≤35 code lines per function, depth ≤2).
- **V. Spec-First with Bounded Exploration** — PASS. All work follows `specs/001-standalone-feature-parity`;
  no prototypes merged.
- **VI. Verification Gate** — PASS. Evidence recorded: `npm run typecheck`, `npm run lint`, `npm run format:check`,
  `npm run audit:shape`, `npm run test:unit`, `npm test`, `npm run build`, `npm run knip`, `git diff --check`.

No amendment or exception was required. Hardware-only checks that could not run (no physical Floor) are recorded as
not hardware-verified in `docs/QUICKSTART-VALIDATION.md`.
