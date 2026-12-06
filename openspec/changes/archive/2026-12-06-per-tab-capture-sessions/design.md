## Context

After `remove-chrome-bridge`, the desktop is the only browser surface, but capture is still modeled as one global session. `CaptureService` owns a single `CaptureSessionStore`, a single `PageSession`, and one video-mode override; `main.ts` maintains a separate `captureTabId`, and `activateTab` stops capture whenever the active tab changes. The Capture panel is a single dock that renders that one global snapshot, so switching tabs either kills the capture or shows another tab's data.

The product model is now explicit: capture belongs to a tab. Each open page tab can capture independently and concurrently; a capture lives as long as its tab (until stopped or the tab closes); data — counters, events, summary, candidates, overrides — is per tab; the Capture panel remains one global dock whose content follows the active tab in real time.

`desktop-browser-shell` already contains a scenario for "capture belongs to another tab", which is currently unreachable because of the stop-on-switch behavior. This change makes that scenario real instead of deleting it.

Dependency: `remove-chrome-bridge` must be archived first because it modifies `capture-session` and `desktop-capture-host`. The deltas here are authored against the final local-only capture model.

## Goals / Non-Goals

**Goals:**

- One capture runner per page tab; concurrent active runners with independent data.
- Tab lifecycle owns the session: tab switch does not end it, tab close does.
- `tabId` as the session and panel key, first-class in snapshots and events.
- One global Capture panel that re-targets the active tab immediately and live.
- Per-tab panel state for counters/events/summary and one-shot candidates.
- Per-tab video-mode and gap-fill overrides layered over global defaults.
- Per-tab tab-strip indicators and a global "N tabs capturing" badge outside Home.
- Agents no longer end user captures by activating a tab.

**Non-Goals:**

- Persistent capture sessions across application restarts.
- Per-tab Capture panel open/closed state; the dock remains globally remembered.
- A hard concurrency cap or queue; capture is independent per tab.
- Moving scan candidates or panel-local logs into durable storage.
- Multi-window capture coordination; the app remains single-window.
- Changes to filters, ledgers, muxing, or ingest behavior.

## Decisions

### D1: Per-tab runner registry with concurrent sessions

`CaptureService` becomes a manager holding `Map<tabId, CaptureRunner>`. A runner owns the session store, page session, track pairer, and per-tab overrides; the manager owns shared config, sink, and muxer.

Alternatives: keep a global single active session (rejected — it cannot give each tab its own state); keep one active session plus a per-tab UI cache (rejected — capture stops on switch, so the cache only stores dead summaries); serialize with a queue (rejected — the user explicitly wants simultaneous capture). No artificial cap is added; resource pressure is surfaced rather than silently throttled.

### D2: `tabId` is the key; view id stays internal

Snapshots and capture events carry `tabId`. The viewer identity (`targetId`, the `WebContents` id) remains available internally for debugger bookkeeping but is no longer merged into UI state in `main.ts`. The global `captureTabId` variable is removed.

Why: two identities already exist and can drift. A tab is the user-visible unit and the panel's data source, so it must be the key.

### D3: Global dock, per-tab data source

The Capture dock remains a single `WebContentsView`. The renderer keeps `Map<tabId, { snapshot, candidates, localLog }>`:
- On tab activation, it requests `captureGetState(activeTabId)` before rendering, so the first frame is the new tab's state.
- It applies incoming `captureState` events only to their `tabId` entry.
- It prunes entries when `tabs` state no longer contains that tab.

Alternatives: remount the panel per tab (loses dock geometry and open state); store a single snapshot and reset on switch (loses per-tab stopped summaries and candidates).

### D4: Global defaults, per-tab overrides

The app config remains the source of global capture defaults: per-host video mode, global video mode, enabled video types, capture-videos switch, size limits, and gap-fill default. Every runner receives config updates. Panel choices for video mode and gap fill are stored as that tab's overrides and reset when that tab's session stops.

Why: making mode/gap-fill global would let one tab's panel change another tab's live capture, which contradicts per-tab data ownership. Keeping defaults global preserves the existing settings surface.

### D5: Lifecycle and cleanup

- Manual stop ends only that tab's session; the stopped summary remains in that tab's state.
- Closing a tab stops and disposes its runner before the view is removed.
- Application quit stops every runner.
- Section switches, panel collapse, and tab switches never stop a runner.
- Restarting capture in the same tab replaces that tab's summary and counters; other tabs are untouched.
- Sessions are ephemeral and are not restored after an application restart.

### D6: Agents share the view, never kill capture

The stop side effect in `activateTab` is removed for all callers, including agent runs. Per-view debugger sharing remains: if a capture already owns a view's debugger session, agent observation reuses it. Closing a tab (user or agent, subject to the existing confirmation) ends that tab's session.

### D7: Indicators

- Tab strip: each tab with an active runner shows its own capture indicator.
- Home toolbar dot: reflects the active tab's session (blinking when it is capturing, static otherwise), matching the existing indicator contract.
- Global badge: the rail's Home destination shows a count of capturing tabs whenever the count is above zero, so captures stay visible from 媒体库 / 标签 / 自动任务 / 设置. Clicking the badge activates Home and opens the Capture panel; it never stops anything.

### D8: IPC and event shape

Capture IPC methods accept an optional `tabId` that defaults to the active tab: `captureStart`, `captureStop`, `captureGetState`, `captureScan`, `captureSaveCandidates`, `captureSetVideoMode`, `captureSetGapFill`. `captureState` events include `tabId`. Tabs state adds a per-tab `capturing` flag so indicators and the global badge can initialize without replaying session events.

### D9: Archive ordering

`remove-chrome-bridge` must archive first. Both changes modify `capture-session` and `desktop-capture-host`; this change's deltas describe the local-only, per-tab end state.

## Risks / Trade-offs

- **Concurrent video capture resource peak** → unique mux temp names already exist; no cap is enforced by design. Keep mux/sink per runner, surface per-tab activity, and revisit throttling only if real usage shows pressure.
- **Higher event volume** → events are bounded per session; the renderer filters by tab and only renders the active one. Do not broadcast full event logs more often than the existing throttled session updates.
- **Stale panel frame on tab switch** → always fetch `captureGetState(tabId)` on activation and ignore events for other tabs; do not rely on the last event arriving.
- **Candidate/log leakage across tabs** → key all panel-local state by `tabId` and prune on tab close; treat candidates as ephemeral and acceptable to lose on panel reload.
- **Background captures invisible outside Home** → global rail badge with count; tab-strip indicators when Home is visible.
- **Stop scope confusion** → the panel's stop button acts on the active tab only; background captures are stopped by visiting their tab or closing it. The badge is informational, not a stop-all.
- **Agent interaction** → removing the stop side effect means agent tab activation no longer protects against a capture running; debugger sharing is already per view, and tab close remains the termination boundary.
- **Archive conflict** → enforce the `remove-chrome-bridge` → `per-tab-capture-sessions` order.

## Migration Plan

1. Extract `CaptureRunner` from `CaptureService` and introduce the registry, keeping existing behavior until the wiring changes.
2. Add `tabId` to snapshots/events, remove `captureTabId`, and delete the stop-on-`activateTab` side effect.
3. Scope capture IPC and config fan-out to runners; add per-tab overrides.
4. Convert the panel to a per-tab viewport with candidate/log maps and fetch-on-activation.
5. Add tab-strip indicators and the global rail badge.
6. Update tests and the four capability specs.

Rollback: revert the change; sessions are ephemeral, so no data migration is involved. Already-ingested media is unaffected.
