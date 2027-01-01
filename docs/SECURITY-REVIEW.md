# Security review — US8 extras (TONE3000 view, updates, IPC)

Date: 2027-01-01. Scope: `ToneViewService.ts`, `ToneViewElectron.ts`, `ToneViewWiring.ts`, `toneViewPolicy.ts`,
`UpdateService.ts`, `LiveWorkerUpdates.ts`, the `hx:tone-view` IPC contract and the preload method.
Automated evidence: `test/unit/floor-parity-security-review.test.ts`,
`floor-parity-tone-view.test.ts`, `floor-parity-updates.test.ts`, `floor-parity-tone-view-panel.test.ts`.

## Results

| Check                                                              | Result | Evidence                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TONE3000 view may only reach TONE3000 origins and the callback URL | pass   | `toneViewNavigation` allows only `https` on `tone3000.com` / `www.tone3000.com` (any path, incl. `/callback`) or exactly the visit's callback. Everything else is refused with a reason.                                                                                                |
| Window-open follows the same allowlist and opens in the same view  | pass   | `ToneViewService` installs the same guard as the navigation guard; `setWindowOpenHandler` denies every window, loading an allowed URL in the view; unapproved URLs are denied.                                                                                                          |
| Tone picked only from the callback URL                             | pass   | `toneViewPicked` requires the exact callback URL and a numeric `tone_id`; a TONE3000 page or another URL never picks.                                                                                                                                                                   |
| View is sandboxed without Node or preload                          | pass   | `ToneViewCreateOptions` is fixed to `preload: null`, `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`, and a dedicated `tone3000` session partition. The Electron adapter passes exactly those webPreferences.                                                       |
| No wide IPC surface                                                | pass   | One channel, `hx:tone-view`, with a closed union `ToneViewRequest` (`open`, `bounds`, `state`, `close`), validated for sender (Workbench window only) and shape in `ToneViewIpcController`; the service validates the URL policy and bounds. Nothing returns file paths or binary data. |
| Preload stays narrow                                               | pass   | `window.hxApi.toneView(request)` is the only new method, a thin `ipcRenderer.invoke`; no generic ipcRenderer is exposed.                                                                                                                                                                |
| Binary data kept out of IPC JSON                                   | pass   | The tone-view contract carries no `Uint8Array`; picture and preset transfers already use file references / the existing binary channels.                                                                                                                                                |
| Update check reads only the project feed                           | pass   | `UpdateService` defaults to `https://api.github.com/repos/larry-lw-chan/HX-Unbound-Electron/releases?per_page=5` with a 10 s timeout; a failure becomes an honest error result.                                                                                                         |
| Update links are allowlisted before opening                        | pass   | `approvedReleaseUrl` allows only `https://github.com/<owner>/<project>/releases` and `/releases/tag/…`; `checkUpdatesAnswer` refuses anything else without calling the browser; only approved URLs reach `openExternal`.                                                                |
| No install / download / telemetry from the update check            | pass   | `UpdateService` only fetches the JSON feed and returns release text and links; opening goes to the system browser.                                                                                                                                                                      |

## Notes and accepted boundaries

- The renderer that opens the view is the trusted Workbench window (sender-checked). The callback URL it passes is
  therefore trusted as given; the service pins the visit to that exact URL and refuses every other callback.
- No Electron `webSecurity: false`, devtools bypass for remote content, or `allowRunningInsecureContent` is set.
- No deviation from the constitution was needed for this slice.

**Conclusion**: no blocking security finding for the US8 extras.
