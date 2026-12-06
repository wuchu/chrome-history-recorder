## 1. Capture core: runner registry

- [x] 1.1 Extract `CaptureRunner` from `CaptureService`: per-runner `CaptureSessionStore`, `PageSession`, `TrackPairer`, active flag, and per-tab video-mode/gap-fill overrides.
- [x] 1.2 Introduce a `CaptureManager` with `Map<tabId, CaptureRunner>` plus shared config, sink, and muxer; expose `start(tabId, target)`, `stop(tabId)`, `getSnapshot(tabId)`, `scan(tabId, target)`, `saveSelected(tabId, target, candidates)`, and `stopAll()`.
- [x] 1.3 Keep one capture per tab: a same-tab start returns the existing snapshot without resetting counters; different tabs start independently.
- [x] 1.4 Fan global config setters (video-mode defaults, enabled types, size limits, capture-videos, gap-fill default) out to every runner; apply per-tab overrides over the defaults.
- [x] 1.5 Add `tabId` to `CaptureSessionSnapshot` and session-started events; remove the separate identity merge.
- [x] 1.6 Add tests for concurrent sessions, independent counters/events, same-tab idempotence, override isolation, tab-close cleanup, and `stopAll`.

## 2. Main-process wiring

- [x] 2.1 Replace the singleton `captureService` usage with the manager keyed by tab; resolve the owning tab for every capture IPC call from an explicit `tabId` or the active page tab.
- [x] 2.2 Remove the `activateTab` stop side effect and the global `captureTabId`; broadcast `captureState` snapshots with `tabId`.
- [x] 2.3 Stop only the closed tab's runner in `closeTab`; stop every runner on application quit.
- [x] 2.4 Add a per-tab `capturing` flag to tabs state and republish it when a session starts, stops, errors, or its tab closes.
- [x] 2.5 Keep capture start/scan/save on Home only; stop and get-state remain callable by tab id.
- [x] 2.6 Update main-process tests for activation not stopping capture, tab-close isolation, and config fan-out.

## 3. IPC, preload, and shared types

- [x] 3.1 Change capture IPC channels to accept an optional `tabId`: `captureStart`, `captureStop`, `captureGetState`, `captureScan`, `captureSaveCandidates`, `captureSetVideoMode`, `captureSetGapFill`.
- [x] 3.2 Update `preload.ts` and `DesktopApi` signatures; add `tabId` to the capture-state event payload and the tabs type.
- [x] 3.3 Update the IPC contract and UI bridge tests for the new payload shape.

## 4. Capture panel as a per-tab viewport

- [x] 4.1 Store panel data in `Map<tabId, { snapshot, candidates, localLog }>` and render only the active tab's entry.
- [x] 4.2 On active-tab change, fetch `captureGetState(activeTabId)` before rendering; apply incoming capture events only to their `tabId`.
- [x] 4.3 Scope start, stop, scan, save, video mode, and gap fill to the active tab; keep the dock open/closed state global.
- [x] 4.4 Prune per-tab panel entries when the tab list no longer contains the tab.
- [x] 4.5 Add renderer tests for tab-switch data isolation and candidate pruning.

## 5. Per-tab indicators

- [x] 5.1 Show a capture indicator on each capturing tab in the Home tab strip.
- [x] 5.2 Add the navigation-rail Home badge with the capturing-tab count, visible in every destination and hidden at zero.
- [x] 5.3 Clicking the badge activates Home and opens the Capture panel without stopping any session.
- [x] 5.4 Keep the Home toolbar dot bound to the active tab's session, static when only other tabs capture.
- [x] 5.5 Add tests for badge count, visibility, and click behavior.

## 6. Verification and docs

- [x] 6.1 Run `openspec validate per-tab-capture-sessions --type change --strict`.
- [x] 6.2 Run `pnpm lint`, `pnpm test`, and `pnpm build`.
- [x] 6.3 In an isolated `BMR_PROFILE=test` session, start capture on two tabs, switch between them, and verify the panel follows the active tab with isolated counters.
- [x] 6.4 Verify stopping one tab leaves the other running, closing a tab ends only its session, and the rail badge reflects the remaining count outside Home.
- [x] 6.5 Verify an agent activation or observation does not end a user capture session.
- [x] 6.6 Update active documentation for the per-tab capture model and the archive-order dependency on `remove-chrome-bridge`.
- [x] 6.7 Archive `remove-chrome-bridge` before archiving this change.
