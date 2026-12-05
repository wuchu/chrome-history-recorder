# desktop

Electron capture browser for macOS. This package is the Phase 1 foundation: a trusted
application shell with sandboxed page and agent views, navigation, security defaults, and
the native Electron/Chromium browser identity.

## Structure

```
src/main.ts              window, views, IPC, navigation state
src/preload.ts           minimal contextBridge for the trusted UI
src/window/layout.ts     pure layout math for chrome and content views
src/ipc/contract.ts      channels, navigation state, URL validation
src/security.ts          view and session hardening
src/menu.ts              application menu and shortcuts
src/agent/               run/step model, userData SQLite store, lifecycle manager
src/agent/pi/            Pi utilityProcess host, protocol, tool bridge
src/agent/tools/         read-only browser tools and WebContents adapter
pi-worker/               Pi worker (ESM, runs in an Electron utilityProcess)
renderer/                trusted UI (plain HTML/CSS/JS for Phase 1)
static/                  start and error pages
test/                    layout, IPC, run store, manager, and Pi host tests
```

## Development

```bash
pnpm --filter desktop build          # tsc + Vite Copilot bundle
pnpm --filter desktop build:renderer # only the React chat island
pnpm --filter desktop check:renderer # verify the UI bundle and page wiring
pnpm --filter desktop check:console-acceptance # CDP acceptance: library, tags, tasks, settings, theme
pnpm --filter desktop start
# with remote debugging for inspection
pnpm --filter desktop start:debug
```

## Copilot React island

The right-side Copilot is now a React island under `renderer/chat/`, bundled
locally with Vite:

- `Bubble`/`Sender`/`ThoughtChain`/`Welcome`/`Prompts` from `@ant-design/x`
- Ant Design dark theme via `ConfigProvider` + `XProvider`
- build output: `renderer/dist/copilot.js` + `copilot.css` (included in packaging)
- trusted chrome CSP allows Ant Design inline styles while keeping scripts self-only
- the rest of the browser shell remains plain DOM

`pnpm --filter desktop check:agent-panel` rebuilds the island first, so checks never
run against a stale bundle. If the bundle fails to load, `#copilot-root` shows a
local fallback message instead of a blank panel.

### Current chat-only mode

Browser execution is currently disabled while the Pi execution mode is being
redesigned. `PiChatService` starts a separate Pi session with `tools: []` and a
conversation-only system prompt; it never creates an `AgentRunManager` run.

- Normal chat, greetings, questions, and follow-ups work and persist in the chat
  thread.
- Pi text deltas stream into the chat; the message area sticks to the bottom while
  the user is at the bottom, and pauses auto-scroll when they scroll up. Sending a
  new message re-pins it to the bottom.
- While waiting/streaming, the send button becomes a red Stop button that cancels
  the active chat request.
- No tool cards, run status, pause/takeover/stop, or browser actions are produced.
- `copilotControl` returns `execution-disabled`; execution UI is not shown because
  chat turns have no run.
- Legacy runs remain readable; new execution runs will be re-enabled when the Pi
  tool-calling execution mode is implemented.

## Security model

- Page tabs are sandboxed, have context isolation, no Node.js, no preload, and no webview tag.
- `chromeView` and trusted section views (media library/settings) have approved
  preloads; page tabs cannot reach the IPC bridge.
- Only the trusted chrome/section surfaces may call IPC handlers.
- Page popups are routed to the active content view or denied.
- `will-attach-webview` is denied; the chrome UI cannot navigate away from local files.

## Browser identity

Page tabs, AI tabs, and shared/isolated partitions expose Electron's native Chromium
identity: the user agent includes `Electron/<version>`, and client hints,
`navigator.userAgentData`, language, and platform version come from the bundled runtime.
The app does not spoof a Chrome version or patch `navigator`.

Some sites (for example Cloudflare-protected media sites) still present a managed
verification challenge to Electron. The app does not attempt to bypass it; the existing
sign-in/verification takeover pauses the run for the user. If a challenge cannot be
completed in this browser, use the Chrome extension or a real Chrome window. Run
`pnpm --filter desktop check:identity` to verify the native identity.

## Backend

The desktop app starts `packages/app` in an Electron `utilityProcess`:

- WebSocket: `ws://localhost:18765`
- HTTP: `http://localhost:18766`
- Workspace: resolved by the existing app config (default `~/.vfs-workspace`)
- `VFS_SQLITE_MODULE` points at the Electron-rebuilt `better-sqlite3-electron`
  alias; the Node backend and tests keep using `better-sqlite3@13.2.0`.

`BackendClient` offers RPC correlation, events, uploads, health, and file/thumbnail
URLs. The cockpit shows backend status and events.

The desktop console is owned by `packages/ui` and loaded as trusted section
pages:

- `library.html` (媒体库), `tags.html` (标签), `tasks.html` (任务), and
  `desktop-settings.html` (设置) are emitted by the `ui` Vite build.
- Every section uses the main preload (`preload.js`) with `contextIsolation:
true` and `nodeIntegration: false`.
- Console code reads and writes through `window.desktop` (`backendRequest`,
  `onBackendEvent`, `captureGetState`, `download`) and persists local
  preferences in `localStorage`.
- The desktop host no longer registers an `options://` scheme or installs a
  `chrome.*` shim, and it does not load the extension build output for UI.
- The Chrome extension keeps its own Options implementation; `ui` and
  `extension` do not import each other.

Native ABI check:

```bash
pnpm --filter desktop rebuild:electron
pnpm --filter desktop check:native
```

## Session

The cockpit exposes a session panel:

- **页面 / Agent** switches the active content view. Capture attaches to the active view.
- **共享登录** gives the agent the same `persist:web` identity as manual browsing.
- **独立会话** recreates the agent view in an `isolated-<id>` in-memory partition;
  it neither sees nor pollutes the shared login.
- **清除共享登录** confirms, then clears storage and cache for `persist:web` and
  reloads the page and shared agent views.

Switching agent profiles destroys the previous agent view and clears a previous
isolated session.

## Agent (P6)

P6.0 spike verified Pi (`@earendil-works/pi-coding-agent` 1.7.0) as the agent
harness: it runs in an app-owned `utilityProcess`, built-in tools are disabled
with `noTools: 'builtin'`, a custom tool is called by the model, Ollama streams
through the OpenAI-compatible endpoint, and sessions persist under an app-owned
directory. A `DefaultResourceLoader` replaces Pi's coding-assistant system
prompt with a capture-agent prompt, and tool results can return images
(`{ type: 'image', data, mimeType }`) for vision decisions.

The optional cloud-provider probe validates consent, the macOS Keychain, and an
OpenAI-compatible provider:

```bash
pnpm --filter desktop spike:pi:cloud:denied   # exit 5, no Keychain access
pnpm --filter desktop spike:pi:cloud          # consent + local mock cloud
pnpm --filter desktop spike:pi:cloud:electron # same under utilityProcess
```

Keys are stored under `com.capturebrowser.pi.spike.cloud` / `cloudprobe` and
written through `security -i` so they never appear in argv. `models.json` only
contains `apiKey: "$PI_CLOUD_API_KEY"`; the worker sets that variable from the
Keychain at runtime. Consent is checked before the Keychain read, and the grant
is recorded in `cloud-consent.json`. See `spike/pi-agent/RESULTS.md`.

Pi is a devDependency while the host is under development; packaging is part of
P9.5. The production tool set will expose only browser, media, and library tools —
never bash or filesystem tools.

## Agent runs (P6.1)

Run and step records live in `userData/agent-runs.db`, separate from the media
workspace. Schema v3 uses WAL, foreign keys with step/event cascade, and `0600`
file mode.

- `AgentRun` carries goal, target URL, shared/isolated profile, status, status
  reason, timestamps, current step, saved/skipped/failed counters, step/duration
  limits, terminal reason, last error, Pi session file, and metadata.
- Statuses: `queued`, `running`, `paused`, `waiting_for_user`, `interrupted`,
  `completed`, `failed`, `stopped`. Terminal runs are immutable; transitions are
  validated.
- `AgentStep` carries a per-run monotonic `seq`, kind (`plan`, `navigate`,
  `observe`, `decide`, `capture`, `wait`, `takeover`, `system`), status, URL,
  candidate, decision, reason, confidence, and payload.
- Startup marks leftover `running` runs and `started` steps as `interrupted`; it
  never resumes them without an explicit user action.
- `main.ts` opens the store with the Electron-ABI `better-sqlite3-electron` and
  closes it on quit. Vitest uses the Node-ABI `better-sqlite3`; the store takes
  the constructor as an option so neither runtime rebuilds the other.
- The store is harness-agnostic; the later Pi `utilityProcess` can open its own
  connection through the same module.

### Lifecycle and limits (P6.2)

`AgentRunManager` owns the run lifecycle above the store:

- One blocking run (`queued`, `running`, or `waiting_for_user`) may exist.
  Paused and interrupted runs can remain for review, but they cannot resume while
  another run is blocking. Starting a second run requires pausing or stopping the
  blocking run.
- `start`, `pause`, `resume`, `stop`, `requestTakeover`, `complete`, and `fail`
  validate transitions, emit events, and call an optional `AgentRunDriver`.
  P6.3 will implement the driver with the Pi host.
- Active time is accumulated in `activeMs` / `activeSince`; paused, takeover, and
  interrupted gaps do not count toward the duration limit.
- A duration timer stops the run when its remaining active time is exhausted. The
  step limit is checked before each new step. Limit stops are recorded as
  `stopped` with `step-limit` or `duration-limit` and emit `run-limit`.
- Driver failures are wrapped in `AgentRunDriverError`; a start failure marks the
  run failed.

### Pi utilityProcess host (P6.3)

`PiAgentHost` implements `AgentRunDriver` on top of `pi-worker/agent-worker.mjs`:

- The worker runs Pi 1.7 with `noTools: 'builtin'`; only the tools sent in the
  init manifest are registered. Built-in bash/read/write/edit are never enabled.
- The host sends browser/media tool manifests and handles `tool-invoke` calls in
  the main process, so future browser/capture tools stay behind our policy
  boundary. Tool results support text and image content. Manifests reach Pi as
  JSON Schema (`Type.Unsafe`), so each main-process handler must validate its
  arguments.
- Tool start/end events become `AgentStep` records; `report_step` is the first
  bridge tool. Text deltas stream through `onText`.
- A pause/stop aborts the Pi prompt, closes the utilityProcess, and keeps the Pi
  session JSONL under `userData/agent/sessions`. Resume re-opens that session and
  prompts a continuation; the run's active time excludes the paused gap.
- Worker errors and unexpected exits fail the run with a redacted reason.
- `main.ts` selects the provider/model from the agent provider config (P6.6).

Real checks (Ollama, Electron utilityProcess):

```bash
pnpm --filter desktop check:pi-host          # tool bridge + completion
pnpm --filter desktop check:pi-host:resume   # pause → kill → session resume
```

Verified: `report_step` produced an `observe` step, the run completed, and the
session JSONL persisted. Pause at ~1.1s active time, resume from JSONL, then
completion at ~11.1s active time.

### Browser tools (P6.4)

The host registers four read-only browser tools against the agent view:

- `navigate` — http(s) only; rejects `javascript:`, `file:`, `data:`, and URLs
  with embedded credentials. Navigation has a timeout and stops on pause/stop.
- `scroll` — up/down/top/bottom or a selector into view.
- `wait` — a duration or until a selector appears, abort-aware.
- `observe` — URL, title, visible text, images, videos, links, performance
  resource entries, scroll state, and a screenshot image.

The tools wrap the agent view's `WebContents`; they do not attach a second
debugger, so `PageSession` can keep capturing the same view. Screenshot capture
waits for paint and retries `capturePage` (a fresh navigation can throw
`UnknownVizError`); if no debugger is attached it can fall back to CDP, which
also covers hidden views. There is intentionally no click, type, submit, or
arbitrary-JS tool.

```bash
pnpm --filter desktop check:pi-host:browser
```

The real check navigates to a local page, observes one image and one video, and
returns a 1280×996 screenshot.

### Media and library tools (P6.5)

- `list_candidates` scans images, video posters/backgrounds, and `<video>` elements.
  It returns candidate IDs, URLs, dimensions, and up to four thumbnail images so
  the model can make vision-based decisions.
- `save_candidates` accepts only IDs from the latest `list_candidates` call. It
  saves through `CaptureService.saveSelected` (VFS `VfsCaptureSink` or the file
  fallback), returns hashes/paths, and updates the run's saved/skipped/failed
  counters.
- `search_library` calls VFS `listFiles` with text, MIME type, tag, source domain,
  sorting, and paging; results include thumbnail and file URLs.

```bash
pnpm --filter desktop check:pi-host:media
```

The real check lists two candidates with two thumbnails and saves `cat.png`. The
library path is exercised with a stub backend; the underlying VFS `listFiles`
contract is covered by existing backend tests.

Direct http/blob candidates (images, posters, fetchable videos) use the one-shot
path. MSE-only videos without a fetchable URL are skipped; wiring the capture
session's video modes into `save_candidates` remains a follow-up.

### Provider configuration and rule fallback (P6.6)

`userData/agent-provider.json` (mode `0600`) selects the provider:

- `activeProvider: "ollama"` is the default. `ollama.baseUrl` and
  `ollama.modelId` default to `http://localhost:11434/v1` and
  `PI_AGENT_MODEL` / the bundled Ollama model.
- `activeProvider: "cloud"` requires a `cloud` object and an explicit
  `consent: { granted: true, grantedAt, scope }`. The key is read from the macOS
  Keychain service `com.capturebrowser.pi.provider`, account = provider id, and
  injected into the worker environment only. `models.json` keeps the
  environment-variable reference, never the secret.
- `extraInstructions` (≤2000 chars) is appended to the capture-agent prompt and
  cannot override the read-only safety rules.

Cloud opt-in currently uses the config file + Keychain (P7 adds settings UI):

```bash
read -rs CLOUD_KEY
printf 'add-generic-password -U -s com.capturebrowser.pi.provider -a mock-cloud -w %s\n' "$CLOUD_KEY" | security -i
unset CLOUD_KEY
# then set activeProvider "cloud" and a consented cloud object in agent-provider.json
```

Ollama is preflighted through `/api/tags`. If the model is missing/unreachable,
cloud consent/key is absent, or Pi worker initialization fails,
`FallbackAgentDriver` uses `RuleBasedAgentDriver`:

- navigate to the run's target URL when present;
- scan the current page for image/video candidates;
- rank by goal keyword matches in labels/URLs, then by area;
- save up to five fetchable candidates through the normal capture sink;
- record `navigate` / `observe` / `capture` steps and update run counters.

The rule pass is deterministic and does not browse further. A cloud provider that
goes down after a successful start is not retried with rule fallback; the run
fails with the provider error.

```bash
pnpm --filter desktop check:pi-host:fallback
```

The real fallback check navigates, finds two candidates, saves the fetchable one,
skips the unavailable video, and completes with `rule-fallback`.

### Sign-in and verification takeover (P6.7)

`SignInMonitor` checks the agent view every 2.5s while a run is running:

- URL/DOM scoring covers visible password inputs, login forms, login URLs/text,
  login dialogs, captcha elements/iframes, and verification phrases. A score of 3
  or more requests takeover.
- Detection calls `requestTakeover` with `sign-in-required` or
  `verification-required`, pauses the Pi/rule driver, switches to the agent view,
  and focuses it so the user can complete authentication.
- The monitor never types credentials, submits forms, or tries to bypass a
  challenge. Requests are de-duplicated per run while waiting and re-armed after
  resume.
- Resuming after authentication is the P7 UI action; until then the run remains
  `waiting_for_user`.

```bash
pnpm --filter desktop check:agent-signin
```

The real Chromium check detects `/login` (score 8) and `/verify` (score 8) and
records `waiting_for_user` with the expected status reasons.

### Read-only policy, domain policy, pacing (P6.8)

`userData/agent-policy.json` (mode `0600`):

```json
{
  "allowedDomains": [],
  "excludedDomains": [],
  "minDomainIntervalMs": 1000
}
```

- Domain entries match exactly or as a parent of subdomains; `excludedDomains`
  wins, and a non-empty `allowedDomains` is an allowlist.
- Navigation accepts only http(s) URLs without embedded credentials and rejects
  state-changing path segments (`logout`, `signout`, `sign-out`, `delete`,
  `remove`, `unsubscribe`).
- Scroll, selector waits, observe, and candidate listing re-check the current
  page; media URLs must pass the same domain policy. `data:` / `blob:` remain
  page-local.
- The rule fallback applies the same navigation/page/candidate checks.
- The Pi host tool guard accepts only report/browser/media/library tools; an
  unregistered state-changing tool would be rejected.
- Per-domain pacing is shared across navigate/scroll/observe/list/save: the first
  action is immediate, later actions on the same normalized domain wait for the
  configured interval.

```bash
pnpm --filter desktop check:agent-policy
```

The real check allows local navigation, blocks a disallowed domain and `/logout`,
and measures two paced observations (~581 ms at a 300 ms interval). P7 adds the
settings UI; until then edit the file and restart.

### Bounded retries and terminal errors (P6.9)

- `retryWithBackoff` caps attempts and applies exponential delays. Aborts, policy
  errors, and permanent failures are not retried.
- `navigate` retries transient network errors up to two attempts per call.
  `PageFailureTracker` counts failures per run/page; success clears the count, and
  three failures produce `AgentTerminalError: page-failure-limit`.
- The Pi host treats a terminal tool error as fatal: it returns the tool error,
  fails the run, and closes the worker. `manager.fail` records a failed `system`
  step before setting `lastError`/`terminalReason`.
- One-shot media saves retry fetch/save failures twice per candidate; the save
  result still reports saved/duplicate/skipped/failed counts.
- Pi's own provider retries remain in effect. Unrecoverable worker errors are not
  reconnected; they terminate the run with a system step and error text.

```bash
pnpm --filter desktop check:agent-policy
```

The real check records `1/2 page failures` on the first bad navigation, then
`page-failure-limit` on the second.

### Persistence and restart recovery (P6.10)

- Schema v3 adds `agent_events`: per-run monotonic `seq`, event type, optional
  step id, message, and redacted JSON data. Events cascade-delete with the run.
- `AgentRunManager` persists every emitted run/step event before notifying
  listeners; persistence errors are reported without stopping the run.
  `listEvents(runId)` exposes the history to P7.
- Run, step, and event records survive reopen. The Pi session JSONL path remains
  on the run; resume re-opens it.
- Startup recovery marks leftover `running` runs and `started` steps as
  `interrupted`, appends a `run-interrupted` event, and never auto-resumes.
  Paused/waiting/interrupted runs remain available for explicit resume.

```bash
pnpm --filter desktop check:native   # Electron ABI store smoke test
```

The 11 store tests include v1→v3 migration, event sequence/cascade, and recovery;
the manager/host suites verify persisted event streams.

### Agent panel (P7.1)

The trusted sidebar starts with an Agent panel:

- Goal and optional target URL (blank uses the current page URL).
- Start, Pause, Resume, Takeover, and Stop controls, disabled according to the
  current run status.
- Current/last run status and profile, goal/target, step/saved/skipped/failed
  counters, active duration, and status/terminal reason.
- `agentGetState/Start/Pause/Resume/Stop/Takeover` IPC and an `agentEvent`
  broadcast; the panel refreshes on events and ticks active time while running.

```bash
pnpm --filter desktop check:agent-panel
```

The renderer check uses a mock `window.desktop`, drives start → pause → resume →
takeover → stop → completion, verifies the DOM/counters, and writes a screenshot.

### Live event stream (P7.2)

- `agentGetEvents(runId, limit)` returns persisted events for the current run.
- The panel syncs incrementally by per-run `seq`, keeps the newest 100 rows, and
  auto-scrolls. A run change clears the stream.
- Each event is a native `<details>` row. The summary shows the type and key
  fields; expanding a step shows kind/title/status/decision/reason/confidence/
  candidate/URL, while run events show status, terminal reason, counts, error, or
  limit. Redacted raw JSON is shown below.
- Live updates arrive through `agentEvent`; state and event refreshes are
  debounced and existing expanded rows are preserved.
- All content is inserted with `textContent`, so page/model text cannot inject
  HTML.

### Watch the agent view (P7.3 — superseded by the global copilot)

The Agent panel has a 查看 Agent / 收起 Agent button:

- Attaching shows the agent `WebContentsView` in the content area; detaching
  returns to the page view.
- The label follows the navigation state, including the automatic agent-view
  switch when a sign-in takeover is requested.
- Detaching only changes the visible view; the agent view and the run continue in
  the background. Existing capture-session rules still stop a manual capture when
  content views switch.

### Control refinement (P7.4)

- Start/Pause/Resume/Takeover/Stop are disabled while an action is in flight and
  show 启动中… / 暂停中… / 恢复中… / 接管中… / 停止中….
- A status hint explains each state. In particular, waiting-for-user says to
  complete login/verification in the agent view and then press Resume; interrupted
  runs offer Resume or Stop.
- Common errors (active-run conflict, no active run, invalid transition, agent
  unavailable) are translated to concise Chinese messages.
- The renderer check verifies pending labels, per-state hints, takeover guidance,
  and Start re-enabling after completion.

### Run history and detail (P7.5)

- The Agent panel's 运行历史 toggle loads up to 50 persisted runs with status,
  goal, time, and counters.
- Selecting a run opens a detail view with goal/target, status/terminal reasons,
  counts, timestamps, limits, session file, the step list, and the same
  expandable event rows. 刷新 reloads the list or selected detail; 返回历史
  restores the list.
- `agentListRuns` and `agentGetRunDetail` are typed, trusted IPC calls; detail
  data comes from the run/step/event tables.

### Provider status and degraded banner (P7.6)

- `AgentProviderStatus` carries active provider, model/base URL, Ollama
  availability, degraded flag, reason, and check time. It is returned in
  `agentGetState` and pushed through `agentProvider`.
- Startup sets it from provider configuration, cloud consent/Keychain checks, and
  the Ollama `/api/tags` preflight. A runtime fallback from Pi updates it to
  rule/degraded with the failure reason.
- The Agent panel shows `Ollama · model`, `Cloud · model`, or a warning banner
  `AI 降级：<reason>。当前使用规则抓取。`. Status reasons are Chinese.
- The renderer check verifies both the normal Ollama banner and a simulated
  degraded banner; screenshots are written to temp paths.

### Dock progress (P7.7)

- `AgentDockIndicator` mirrors the active run into the macOS Dock badge:
  running shows the saved count (or `●` before the first save), queued `…`,
  paused `Ⅱ`, and waiting-for-user/interrupted `!`. Terminal/no active run
  clears it.
- Waiting-for-user bounces once (`informational`); the bounce is cancelled when
  the run resumes, stops, fails, or completes. Shutdown clears the badge.
- Main seeds from the active run (including an interrupted run at startup) and
  refreshes on every manager event.
- `pnpm --filter desktop check:dock` drives a real Electron Dock; unit tests cover
  the transition logic.

### Tabs and content view lifecycle (P8.1)

- `BrowserTabModel` tracks tab order and the active tab, pins the single agent
  tab, keeps at least one page tab, and selects the nearest remaining tab when
  the active one closes.
- Main owns one `WebContentsView` per tab. Only the active view is attached;
  navigation, capture, profile reset, popups, and shortcuts use the active tab.
  Inactive navigations/titles still refresh the tab list, and the agent view is a
  pinned tab that stays alive while the user is on a page.
- IPC: `tabsGetState`, `tabCreate`, `tabClose`, `tabActivate`; `tabs` broadcasts
  the snapshots used by the P8.2 tab strip. `viewSwitch` remains compatible.
- `pnpm --filter desktop check:tabs` exercises real Electron views, attach/
  detach, close/destroy, pinned-tab, and last-page rules.

### Test coverage (P6.11)

- Exhaustive run transition matrix over every status pair; terminal statuses are
  immutable.
- Tool policy tests assert the registered report/browser/media tools exactly match
  the read-only allowlist, and that click/type/submit/evaluate/bash/write are
  rejected.
- Pi mapping tests cover tool name/manifest/args → step kind/title/URL/candidate,
  tool results → step status/decision/confidence/reason, exclusion of image bytes,
  oversized-detail truncation, and result normalization.
- Full workspace suite: **784 passed / 1 skipped**. P6 runtime is complete; P7 adds
  the agent progress UI.

## Diagnostics

Capture session events, backend events, and backend stdout/stderr pass through
`diagnostics/redact` before they reach the UI or console:

- URLs keep origin + path; query and fragment are replaced.
- Cookie, authorization, password, token, session, and signed-URL keys are replaced.
- `data:` URLs are fully redacted.

## Capture

- `PageSession` owns one CDP debugger connection per content view.
- Images are read with `Network.getResponseBody` and stored through a
  `CaptureSink` (the file sink writes to `app.getPath('userData')/captures`).
- `re-download` fetches the complete resource with the shared session.
- `buffer-only` uses `Network.streamResourceContent` + `Network.dataReceived`,
  a range ledger, and bounded gap fill.
- Separate MSE audio/video tracks are paired by page URL and start time, then
  muxed with `ffmpeg -c copy`.
- One-shot scan collects page media and saves selected candidates without
  creating a capture session.

Run the local capture harness:

```bash
pnpm --filter desktop test-server   # http://127.0.0.1:8899/
pnpm --filter desktop start:debug   # app with CDP on 9444
```

See `CAPTURE-CHECKLIST.md` for the verified local and real-Douyin scenarios.

### Browser shell completion (P8.2–P8.9)

- Tab strip with create/activate/close/middle-click and ⌘T/⌘W.
- Permission requests use the trusted full-page overlay (Allow/Deny, 30s timeout,
  per-origin decision cache); Escape denies.
- Page find bar (⌘F, counts, next/previous), per-tab zoom (toolbar and ⌘+/−/0),
  page context menus, and per-view developer tools.
- `render-process-gone` recreates that tab's view and reloads the last URL.
- Browser session restore (`userData/browser-session.json`, http/https only, max
  20 pages) and atomic saves on debounce/close/quit.
- Overlay strategy: trusted chrome view is raised above content for app dialogs;
  native save/file dialogs remain native; content is re-attached after resolve.

### Media protocol, packaging, and updates (P9)

- Privileged `media://vfs/files/<hash>` and `.../thumbnail?size=` handlers serve
  blobs/thumbnails with Range, ETag, 304/416, HEAD, and cache headers.
- Desktop Options sets `__VFS_HTTP_BASE_URL__ = 'media://vfs'`; desktop download
  IPC accepts media URLs. Local HTTP remains internal and binds `127.0.0.1`.
- `electron-builder.yml` packages arm64 dmg/zip; `scripts/prepare-package.mjs`
  deploys the backend under `Resources/backend` (shims for `vfs`/`ai`).
- App icon: `build/icon.svg` is the single source of truth. `pnpm icons:generate`
  rasterizes it to `build/icon.png` (electron-builder derives the `.icns`) and to
  `packages/extension/public/icon/{16,32,48,96,128}.png`. The root `build` script
  regenerates icons first; `pnpm icons:check` validates dimensions and the built
  extension manifest.
- `pnpm --filter desktop dist:mac` builds unsigned; signing uses the standard
  `CSC_*` identity, and `dist:mac:notarize` uses electron-builder's notarization
  with `APPLE_ID` / `APPLE_APP_SPECIFIC_PASSWORD` / `APPLE_TEAM_ID`.
- Auto updates are enabled only in packaged builds with
  `CAPTURE_BROWSER_UPDATE_URL` (generic feed; download + install on quit).
- Preferences persist launch-at-login; a Tray menu shows the window, creates tabs,
  and offers agent pause/resume/stop/quit.
- Ollama is rechecked via `agentCheckProvider` and every 60s; the panel offers
  recheck and `ollama serve` / `ollama pull <model>` guidance.

See `MANUAL-CHECKLIST.md` for target-site and release verification.
Internal unsigned test builds: see `INTERNAL-TEST-BUILD.md` for install steps,
data location, Copilot requirements, and known limitations.
Full checks: `pnpm lint`, `pnpm test`, `pnpm format:check`,
`pnpm --filter desktop check:tabs`, `check:app-tabs`, `check:omnibox`,
`check:dock`, `check:agent-panel`, and a packaged-app smoke launch. The omnibox
check verifies that a query creates the overlay view, rows render, a first-click
accept navigates, the overlay closes, blocked schemes are rejected, and
`localhost` uses `http`.

### Global navigation and sections

- 左侧全局导航 rail:首页 / 媒体库 / 标签 / 任务 / 设置,可折叠(56px ↔ 200px),是唯一的应用级导航。折叠状态与当前分区持久化。
- **首页** 是唯一的浏览器:page-tab strip、地址栏、active page 视图和底部 Capture 面板;浏览器标签只用于浏览外部网页。
- 媒体库 / 标签 / 任务 / 设置 是 singleton **section view**,不再是 tab strip 里的 app tab;切换时 detach 不销毁,重复进入复用已有视图。
- **媒体库** 渲染真实的瀑布流网格(`MediaLibrary` / `VirtualMasonryGrid`),全宽铺满,不显示控制台外壳或它自己的左导航。
- **设置** 把 AI 设置与桌面设置合并到一页(会话/登录、开机启动、重启后端 + Ollama/视频捕获/外观/工作区/高级诊断)。
- app-tab 概念已移除:不参与 AI 工具、捕获目标或浏览器会话恢复;地址栏在非首页分区不显示。
- **地址栏 omnibox**:输入经 `resolveOmniboxInput` 判定 URL 或搜索(默认 Google),`localhost`/IP 使用 http;支持 `Cmd/Ctrl+Enter` 强制 URL、`Alt+Enter` 新标签、内联补全和 Shift+Delete 删除历史。候选来自已打开的用户 page tab 与本机 `userData/omnibox-history.db`,由独立 trusted overlay view 渲染在地址栏下方;页面不缩放、不重排。历史上限 5000 条,可在 设置 → 桌面 中清除,或在设置里切换搜索引擎。
- 窗口使用 macOS 自定义标题栏(`titleBarStyle: hiddenInset`):顶部全宽 title band 左侧预留交通灯,首页标签条、分区标题和 Chat 开关都在 band 内;rail 与 Chat 从 band 下沿开始,原生全屏时交通灯预留区收起。
- Chat 是全局右栏,由 title band 尾部按钮切换,在所有分区可用;底部 Capture 面板仅在首页显示(切换到分区时后台捕获不中断)。
- 原生保存/文件对话框和 detached DevTools 仍是 OS/开发例外。

### Global browser copilot (current)

The fixed Agent tab has been removed. The right sidebar is now a global chat:

- Messages create persisted turns; tool steps appear as expandable cards; the
  assistant posts a final summary.
- AI browser/media tools operate the active page tab by default or an explicit
  `tabId`; `tabs_list/tabs_open/tabs_activate/tabs_close` manage tabs.
- AI-owned tabs are marked with `◆`; closing a user-owned tab requires a trusted
  confirmation overlay (deny is the default).
- Messages sent during a run are queued; “中断并发送” stops the active run and
  starts the new direction.
- Pause/resume/takeover/stop live in the chat status strip. User keyboard/pointer
  input in the controlled tab pauses the run for takeover.
- Shared runs use `persist:web`; isolated runs use an AI-owned isolated tab and
  clean up its partition on switch.
- The tool surface remains navigation/observation/media only: no click, type,
  form submission, or arbitrary JavaScript. `tabs_*` and history tools are the
  only browser-control additions.
- Chat threads/messages/turns live in schema v4 of `agent-runs.db`; old runs are
  available on demand via 设置 → 查看旧运行. `viewSwitch('agent')` is removed.
- Rollback is by reinstalling the previous release (no runtime legacy flag is
  shipped). Schema v4 is additive, but older builds reject a newer
  `user_version`; keep a pre-upgrade `agent-runs.db` backup if rollback must
  preserve chat history.

## Phase 1 status

- [x] electron package, build scripts, root workspace wiring
- [x] BaseWindow layout manager and start/error pages
- [x] trusted preload + typed IPC contract
- [x] security defaults
- [x] navigation state sync and address-bar controls
- [x] application menu and page-focused shortcuts
- [x] native Electron/Chromium identity and `check:identity`
- [x] CDP capture host, one-shot capture, and session store
- [x] MSE audio/video pairing + FFmpeg mux
- [x] backend integration (utilityProcess, VFS upload, events)
- [x] desktop-owned console UI in trusted section views
- [x] shared session UI: page/agent switch, shared/isolated profiles, clear login
- [x] diagnostics redaction for URLs, cookies, and credentials
- [x] P6.0 Pi harness spike (built-ins disabled, custom tools, sessions)
- [x] P6.1 agent run/step store (`userData` SQLite)
- [x] P6.2 agent run lifecycle and limits
- [x] P6.3 Pi utilityProcess host and tool bridge
- [x] P6.4 read-only browser tools and screenshots
- [x] P6.5 media candidates, saving, and library search
- [x] P6.6 provider configuration, prompt config, and rule fallback
- [x] P6.7 sign-in/verification detection and takeover
- [x] P6.8 read-only policy, domain policy, and pacing
- [x] P6.9 bounded retries and terminal error recording
- [x] P6.10 event persistence and restart recovery
- [x] P6.11 transition, tool policy, and Pi mapping tests
- [x] P6 agent runtime complete
- [x] P7.1 agent panel with goal, status, counts, and controls
- [x] P7.2 live event stream with expandable decisions
- [x] P7.3 agent view attach/detach
- [x] P7.4 control pending states, hints, and friendly errors
- [x] P7.5 run history and detail views
- [x] P7.6 provider status and degraded-mode banner
- [x] P7.7 dock progress indicator
- [x] P7 — Agent panel and progress UI complete
- [x] P8.1 multi-tab model and content view lifecycle
- [x] P8.2–P8.9 tab strip, permissions, find, zoom, context menus,
      crash recovery, session restore, and overlays
- [x] P9.1–P9.8 media protocol, HTTP restriction, packaging, updates, login/tray,
      and Ollama guided setup
- [x] P10 architecture/README/desktop docs, coverage, manual checklist, extension
      retirement criteria, full checks, packaged smoke, and OpenSpec archive
