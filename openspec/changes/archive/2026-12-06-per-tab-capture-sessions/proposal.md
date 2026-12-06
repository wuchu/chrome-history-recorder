## Why

Capture is currently a single global session: starting on another tab, or merely switching tabs, ends the running capture, and every tab shares one set of counters, events, and panel state. The user expects the capture panel to belong to each open tab — one panel view per tab's progress, sessions living as long as their tab, and several tabs capturing at once while the dock re-targets to whichever tab is active.

## What Changes

- **BREAKING** Replace the single global capture session with one capture runner per page tab. Sessions are concurrent and independent.
- **BREAKING** Tab switching no longer stops capture. A session ends only on an explicit stop, tab close, debugger detach, or application shutdown.
- Make `tabId` the session key and a first-class snapshot field; remove the separate global `captureTabId` and the snapshot/tab merge in the main process.
- Capture IPC (`start`, `stop`, `getState`, `scan`, `saveCandidates`, `setVideoMode`, `setGapFill`) scopes to an explicit or active `tabId`.
- Keep the Capture panel as one global right-side dock: its data source follows the active page tab, re-targets immediately on activation, and renders that tab's live counters, events, summary, and scan candidates. Candidates and panel-local logs are stored per tab.
- Global capture defaults (per-host video mode, enabled types, size limits, capture-videos) fan out to every runner. Video mode and gap-fill choices made in the panel become per-tab overrides over those defaults.
- Remove the agent-side side effect where activating a tab ends a user capture; per-view debugger sharing continues so an agent and a capture can use the same view.
- Add per-tab capture indication in the tab strip, keep the Home toolbar dot bound to the active tab's session, and add a global "N tabs capturing" badge visible outside Home so background captures are not invisible.
- Update the capture, browser-shell, capture-host, and capture-agent specs to describe concurrent per-tab sessions and the panel-as-viewport model.

Dependency: this change modifies requirements also touched by `remove-chrome-bridge`. Archive `remove-chrome-bridge` first; this change's deltas are written against the post-removal (local-only) state.

## Capabilities

### New Capabilities

<!-- None: this change only modifies existing capabilities. -->

### Modified Capabilities

- `capture-session`: replace the single-global-session model with concurrent per-tab sessions; move identity, lifecycle, snapshot, summary, and one-shot candidate scope to the owning tab.
- `desktop-capture-host`: allow multiple view-scoped sessions at once, make configuration fan out to every runner, and never end sessions because the active tab changed.
- `desktop-browser-shell`: define the Capture panel as one global dock bound to the active page tab, plus per-tab tab-strip indicators and a global background-capture badge.
- `desktop-capture-agent`: keep in-flight captures alive when the agent activates or observes another tab, and describe the panel as the active tab's capture view.

## Impact

- `packages/desktop`: `CaptureService` split into a runner registry plus per-tab state; main-process session wiring, IPC handlers, tab activation/close, app shutdown, and tab-state broadcasts; preload capture API signatures.
- `packages/ui`: capture panel becomes a tab-driven viewport with per-tab snapshot/candidate maps; shell tab strip indicators; rail or title-band capture badge; capture types.
- Tests: capture service, session store, IPC contract, shell indicator, and new concurrency/lifecycle cases.
- Specs: the four capabilities above; no new data model or storage changes.
- Users: multiple tabs can capture simultaneously; switching tabs no longer interrupts capture; closing a tab ends only that tab's capture.
