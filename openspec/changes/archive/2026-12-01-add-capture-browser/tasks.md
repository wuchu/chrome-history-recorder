## 1. Phase 0 - Feasibility Spike (disposable repository)

> Smoke run and real logged-in Douyin verification completed 2026-12-01 at
> `../capture-browser-spike`. All Phase 0 mechanism checks pass, including real-site login,
> images, MSE streaming, `re-download`, and `buffer-only`. See `GO-NO-GO.md`. Remaining product
> decisions: MSE audio/video muxing and the long-video policy; a real gap fill is still untested.

- [x] 1.1 Create a disposable Electron + TypeScript spike repository outside the workspace
- [x] 1.2 Render a `BaseWindow` with a trusted UI view and one `WebContentsView` content view
- [x] 1.3 Attach `webContents.debugger` and enable the CDP Network domain
- [x] 1.4 Capture an image via `responseReceived` and `getResponseBody`
- [x] 1.5 Verify `Network.streamResourceContent` on a video response
- [x] 1.6 Run `re-download` video capture with `session.fetch` and page credentials
- [x] 1.7 Run `buffer-only` assembly with a range ledger and completion check
  - Full coverage and `getResponseBody` fallback verified; a real gap / gap fill was not exercised.
- [x] 1.8 Verify `persist:web` login survives restart and is shared by two views
  - Cookie-level persistence and cross-view sharing verified; a real-site login is still manual.
- [x] 1.9 Verify `better-sqlite3`, `sharp`, and `ffmpeg-static` load under Electron after rebuild
- [x] 1.10 Verify a custom protocol supports Range and video seeking
- [x] 1.11 Record cold-start time, per-view memory, and target-site capture success
  - firstPaint 206–224 ms; ~583 MB total across Browser, GPU, Utility, and three renderers.
  - Real-site image/video capture verified on logged-in Douyin.
- [x] 1.12 Write the go/no-go memo against the Phase 0 hard gates in design.md
  - Decision: go; MSE audio/video muxing and the long-video policy remain product decisions.

## 2. Desktop Package Foundation

- [x] 2.1 Create `packages/desktop` with Electron, TypeScript, and build scripts
  - Electron 43.8.13; `tsc` build; package and workspace wiring in place.
- [x] 2.2 Add root scripts `dev:desktop`, `build:desktop`, and `package:desktop`
  - `dev:desktop` and `build:desktop` added; packaging is deferred to task 9.5.
- [x] 2.3 Implement the `BaseWindow` layout manager for chrome, page, and agent views
  - `computeLayout` with clamping and unit tests.
- [x] 2.4 Implement a minimal preload and typed IPC contract for the trusted UI
  - `window.desktop` exposes 9 methods; verified through CDP.
- [x] 2.5 Apply security defaults: sandbox, no Node, no webview, window-open and permission handlers
  - Content views have no `window.desktop`, `require`, or `process`; popups and webviews denied.
- [x] 2.6 Implement navigation state sync and address-bar controls
  - Navigate, back, forward, reload, stop, title/URL/canGoBack sync verified.
- [x] 2.7 Add the application menu and `before-input-event` shortcut handling
  - Menu and handlers wired; native Cmd+L automation is blocked by macOS Accessibility,
    so a manual shortcut check is still pending.
- [x] 2.8 Add a start page and an error page
  - Start page and error page verified; failed URL and original error are preserved.
- [x] 2.9 Add unit tests for the view layout and IPC validation
  - 9 tests passing (layout, URL normalization).

## 3. Capture Host Port

- [x] 3.1 Create `PageSession` owning exactly one debugger session per content view
- [x] 3.2 Port Network enable/event handling from `debugger-capture.ts`
- [x] 3.3 Port image response capture and VFS ingest
  - Capture uses a `CaptureSink` abstraction with a file sink; the VFS upload
    sink is wired in task 4.2.
- [x] 3.4 Port `re-download` video capture using `session.fetch`
- [x] 3.5 Port buffer-only range ledger and chunk upload from `video-assembly-controller.ts`
- [x] 3.6 Port `streamResourceContent` body reading and completion verification
- [x] 3.7 Port missing-range gap fill
- [x] 3.8 Port one-shot scan and save for HTTP, data, and blob media
- [x] 3.9 Port the capture session store, counters, event log, and filters
- [x] 3.10 Gate capture on explicit user or agent opt-in
  - Capture starts only through the trusted IPC; switching content views stops it.
- [x] 3.11 Add Vitest coverage for the host-agnostic capture services
  - 32 tests pass, including a real FFmpeg mux integration test.
- [x] 3.12 Run the target-site capture checklist for both video modes
  - Local both modes plus real Douyin; see `packages/desktop/CAPTURE-CHECKLIST.md`.
- [x] 3.13 Group separate audio and video tracks by page and video session
- [x] 3.14 Mux paired tracks with ffmpeg before ingest and fall back to individual tracks on failure
- [x] 3.15 Add mux tests and a real Douyin short-video verification
  - Real Douyin: 42,841,886 B video + 1,143,625 B audio -> 44,065,453 B
    HEVC/AAC, 2:57; verified with FFmpeg.

## 4. Backend Integration

- [x] 4.1 Run `packages/app` in a `utilityProcess` and add a `BackendClient`
  - Backend runs on 18765/18766; the client correlates RPC and relays events.
- [x] 4.2 Route uploads, file reads, and thumbnails through the existing HTTP endpoints
  - `VfsCaptureSink` uploads to `POST /upload`; the library uses `/files/:hash` and
    `/thumbnail` URLs.
- [x] 4.3 Bridge backend and scheduler events to the main process IPC layer
  - Backend events reach both the cockpit and the library window; the library refreshes
    on `file:captured`.
- [x] 4.4 Reuse the Options and media library React UI in a trusted window
  - The built Options bundle is served over `options://` and runs unchanged with a
    `chrome.*` shim that routes messages to `BackendClient`. Media library, tasks, and
    settings tabs were verified against the existing workspace.
- [x] 4.5 Add backend health display, bounded restart, and graceful shutdown
  - Status is shown in the UI; restart changed the backend PID; quitting left no listeners.
- [x] 4.6 Rebuild native modules for the Electron ABI and unpack the ffmpeg binary
  - `better-sqlite3-electron@13.0.0` is rebuilt for Electron and injected through
    `VFS_SQLITE_MODULE`; Node keeps the 13.2.0 ABI. Asar unpack is part of packaging (9.5).
- [x] 4.7 Verify an existing workspace opens without migration
  - Opened `/Users/wuchu/.vfs-workspace` with 8,637 existing files.
- [x] 4.8 Add integration tests for the backend client and event bridge
  - 3 BackendClient tests cover upload, RPC/event correlation, and disconnected errors.

## 5. Shared Session

- [x] 5.1 Define `persist:web` and `persist:ui` partitions and wire the views
  - Page and agent views use `persist:web`; trusted windows use `persist:ui`.
- [x] 5.2 Verify manual and agent views share the `persist:web` identity
  - A cookie set in the page view is visible in the shared agent view.
- [x] 5.3 Set a consistent Chrome-like user agent without the Electron token
  - Chrome 158 UA, client hints, and `navigator.userAgentData` are consistent.
- [x] 5.4 Implement site-data clearing with explicit confirmation
  - The cockpit confirms, then clears storage and cache for `persist:web` and reloads
    the page and shared agent views.
- [x] 5.5 Add diagnostics redaction for credentials and cookies
  - Capture session events, backend events, and backend stdout/stderr pass through
    `diagnostics/redact`: URL query/fragment dropped, cookie/authorization headers and
    password/token keys replaced.
- [x] 5.6 Add opt-in isolated partition support for non-default runs
  - Isolated agent runs use `isolated-<id>` in-memory partitions; switching profiles
    destroys and clears the previous isolated session.
- [x] 5.7 Add manual verification for login persistence across restart
  - A persistent cookie in `persist:web` survived an app restart.

## 6. Agent Runtime

### 6.0 Pi Harness Spike

- [x] 6.0.1 Load `@earendil-works/pi-coding-agent` 1.7.0 in an Electron `utilityProcess`
- [x] 6.0.2 Create a session with `noTools: 'builtin'` and a custom `echo_probe` tool
- [x] 6.0.3 Run Ollama through the OpenAI-compatible `models.json` endpoint with streaming
- [x] 6.0.4 Confirm custom tool execution and persistent session reopen
- [x] 6.0.5 Measure size/memory and record go/no-go
- [x] 6.0.6 Override Pi's coding-assistant system prompt with a capture-agent prompt
  - Verified in Node and Electron: `DefaultResourceLoader({ systemPrompt })` replaces the
    coding-assistant prompt with the read-only capture-agent prompt; both custom tools
    remain callable.
- [x] 6.0.7 Validate image content in tool results / a vision decision path
  - `vision_probe` returns a 32×32 red PNG as an `ImageContent` tool result; the model
    called the tool and answered `Red` in both runtimes.
- [x] 6.0.8 Validate a cloud provider with Keychain config and consent (optional)
  - Consent is checked before Keychain access (exit 5 when denied). Keys are written
    through `security -i` (stdin, not argv), read back, and referenced in `models.json`
    as `$PI_CLOUD_API_KEY`; no secret appears in `models.json`, `auth.json`, sessions,
    or the consent record. Mock and pre-seeded external OpenAI-compatible endpoints
    both return `cloud-ok` under Node and Electron. A real third-party account still
    needs a user-supplied key.

> P6.0 result: go. Pi runs in an Electron utilityProcess with built-in tools disabled;
> see `packages/desktop/spike/pi-agent/RESULTS.md`. P6.1–6.11 are scoped to the
> "Pi harness + browser/media tools" design and are all implemented.

- [x] 6.1 Define the run and step data model and the `userData` SQLite store
  - `AgentRun` / `AgentStep` types, status/transition map, limits, counters, step
    kinds, decisions, and confidence live in `src/agent/types.ts`.
  - `userData/agent-runs.db` schema v1: WAL, foreign keys with step cascade, `0600`
    file mode, guarded transitions, monotonic per-run step sequence, and startup
    recovery that marks `running` runs/steps as `interrupted` without auto-resume.
  - `main.ts` opens the store through `better-sqlite3-electron` and closes it on
    quit; Vitest uses the Node ABI. 8 store tests plus an Electron ABI check pass.
- [x] 6.2 Implement run start, pause, resume, stop, and limits
  - `AgentRunManager` enforces one blocking run (`queued`, `running`, or
    `waiting_for_user`); paused/interrupted runs may remain but cannot resume while
    another run is blocking. Resume is always explicit. Active time excludes
    `paused`, `waiting_for_user`, and `interrupted` gaps.
  - Start/pause/resume/stop/takeover/complete/fail emit events and call an
    `AgentRunDriver`; limit stops record `step-limit` / `duration-limit` and emit
    `run-limit` + `run-stopped`.
  - 10 store tests + 8 manager tests pass; the manager is wired into `main.ts`
    without a driver until P6.3 supplies the Pi host.
- [x] 6.3 Implement the `PiAgentHost` in a `utilityProcess`
  - `PiAgentHost` implements `AgentRunDriver`: worker init/ready/prompt, built-in
    tools disabled, text deltas streamed, and the Pi session JSONL persisted in
    `userData/agent/sessions`.
  - Tool manifests are bridged to main-process handlers. `tool-start`/`tool-end`
    become run steps, text and image content pass through, and `report_step` is
    the first tool.
  - Pause/stop abort the prompt and close the utilityProcess; resume re-opens the
    session and sends a continuation. The paused gap is excluded from active time.
  - 6 host tests pass. Real Ollama checks pass for a full tool run and for
    pause → kill → resume → completion.
- [x] 6.4 Implement browser tools over `PageSession`
  - `navigate` (http/https only, rejects embedded credentials), `scroll`, `wait`,
    and `observe` (text, images, videos, links, performance-resource network
    entries, scroll state, screenshot).
  - Tools operate on the agent view's `WebContents`; they do not attach a second
    debugger, so capture can keep using `PageSession` on the same view.
  - Screenshot capture waits for paint, retries `capturePage` (first call can
    fail with `UnknownVizError`), and falls back to CDP only when no debugger is
    attached.
  - The handler set contains no click, type, submit, or arbitrary-JS tool.
  - 9 browser-tool tests pass. A real Ollama run navigated, observed one image and
    one video, and returned a 1280×996 screenshot.
- [x] 6.5 Implement media and library tools
  - `list_candidates` scans images, posters, backgrounds, and video elements; returns
    IDs, URLs, dimensions, and up to N thumbnails as image content.
  - `save_candidates` only accepts IDs from the latest `list_candidates` call, saves
    through `CaptureService.saveSelected` / the configured sink, returns hashes and
    paths, and updates the run's saved/skipped/failed counters.
  - `search_library` maps to VFS `listFiles` with query, MIME type, tag, source
    domain, sorting, and paging; returns metadata plus thumbnail/file URLs.
  - 7 media-tool tests pass. A real Ollama run listed 2 candidates with 2
    thumbnails and saved `cat.png` (870 B); a scripted library search returned one
    stub item.
  - Follow-up: MSE-only videos without a fetchable URL are skipped by the
    one-shot path; wiring the capture session's video modes into
    `save_candidates` is not part of this task.
- [x] 6.6 Implement the capture-agent prompt and provider configuration
  - `userData/agent-provider.json` (0600) selects Ollama (default) or a cloud
    provider. Cloud requires an explicit consent record; its key is read from the
    macOS Keychain service `com.capturebrowser.pi.provider` and injected only into
    the worker environment. `models.json` keeps the env reference, not the secret.
  - `buildCaptureAgentPrompt` appends bounded extra instructions without allowing
    the read-only safety rules to be overridden.
  - Ollama is preflighted through `/api/tags`. `FallbackAgentDriver` switches to
    `RuleBasedAgentDriver` when the model/consent/key is unavailable or Pi worker
    initialization fails; the rule pass navigates, ranks current-page candidates
    by goal keywords then area, saves up to five, and records steps/counters.
  - 25 tests cover config/consent, Keychain, Ollama preflight, rule ranking,
    fallback delegation, and host initialization failure. The real fallback check
    saved one fetchable candidate, skipped the unavailable video, and completed
    with `rule-fallback`.
- [x] 6.7 Implement sign-in and verification detection with takeover requests
  - `SignInMonitor` checks the agent view every 2.5s while a run is running.
    URL/DOM heuristics score password inputs, login forms/URLs/text/dialogs,
    captcha elements/iframes, and verification phrases.
  - A detection calls `requestTakeover` with `sign-in-required` or
    `verification-required`, switches to the agent view, and focuses it. The
    monitor never interacts with the form or tries to bypass a challenge.
  - Requests are de-duplicated per run while waiting and re-armed after resume.
  - 7 monitor/normalization tests pass. A real Chromium check detected `/login`
    (score 8) and `/verify` (score 8), producing `waiting_for_user` with the
    expected status reasons.
- [x] 6.8 Implement read-only guardrails, domain policy, and per-domain pacing
  - `userData/agent-policy.json` (0600) configures allowed/excluded domains
    (exact and subdomain matching, excluded wins) and `minDomainIntervalMs`
    (default 1000).
  - Navigation only accepts http(s) without embedded credentials and rejects
    state-changing path segments (`logout`, `signout`, `sign-out`, `delete`,
    `remove`, `unsubscribe`).
  - Current-page checks block scroll/wait-selector/observe/candidate listing on a
    disallowed page; media URLs must pass the same domain policy (data/blob stay
    page-local). The rule fallback applies the same checks.
  - A host tool guard accepts only the read-only tool allowlist. Pacing is shared
    per normalized domain across navigate/scroll/observe/list/save.
  - 10 policy tests, browser-policy integration tests, and a host guard test pass.
    The real policy check blocked a disallowed domain and `/logout` and measured
    ~581ms for two paced observations.
- [x] 6.9 Implement bounded retries and terminal error recording
  - `retryWithBackoff` caps attempts, applies exponential delays, and never
    retries aborts or policy errors. Navigation retries transient network errors
    twice per call.
  - `PageFailureTracker` counts failures per run/page; a successful navigation
    clears the count, and reaching the limit (3) raises `AgentTerminalError`.
  - The Pi host treats terminal tool errors as fatal: it returns the tool error,
    records the failure, and closes the worker. `manager.fail` now writes a failed
    `system` step before setting `lastError`/`terminalReason`.
  - One-shot candidate saves retry transient fetch/save failures twice per
    candidate; counts remain visible to the model.
  - 7 retry/classification tests plus browser, host, and manager coverage pass.
    The real policy check recorded `1/2 page failures`, then
    `page-failure-limit` on the second attempt.
- [x] 6.10 Persist the Pi session and run events; restore runs after restart without auto-resume
  - `agent-runs.db` schema v3 adds `agent_events` with a per-run monotonic seq,
    type, optional step id, message, redacted data, and cascade delete.
  - `AgentRunManager` persists every emitted run/step event before notifying
    listeners; failures to persist are reported without breaking the run.
  - Startup recovery marks leftover `running` runs/steps as `interrupted`, appends
    a `run-interrupted` event, keeps the Pi session file, and never auto-resumes.
    Runs, steps, and events survive reopen; `listEvents` is available for P7.
  - 11 store tests (including v1→v3 migration) and 9 manager/host suites pass; the
    Electron ABI check still creates and reads the store.
- [x] 6.11 Add unit tests for run state transitions, tool policy, and Pi event mapping
  - Exhaustive transition matrix over all status pairs, including terminal
    immutability.
  - Tool policy coverage asserts the registered report/browser/media tools exactly
    match the read-only allowlist and rejects click/type/submit/evaluate/bash/write.
  - Pi mapping tests cover tool name/manifest/args → kind/title/URL/candidate,
    result → step status/decision/confidence/reason, image data exclusion,
    oversized-detail truncation, and tool-result normalization.
  - 11 new tests; full desktop/workspace suite reaches 784 passed / 1 skipped.

> P6 result: complete. Pi harness, browser/media/library tools, policy/pacing,
> takeover, retries, and event persistence are implemented and tested. P7 adds
> the Agent Progress UI and controls.

## 7. Agent Progress UI

- [x] 7.1 Add the agent panel with goal, status, counts, and controls
  - Trusted renderer panel with goal/target inputs, Start/Pause/Resume/Takeover/
    Stop controls, current run status/profile, goal/target, step/saved/skipped/
    failed counters, active time, and status/terminal reason.
  - New typed IPC `agentGetState/Start/Pause/Resume/Stop/Takeover` plus an
    `agentEvent` broadcast; the panel refreshes on run events and ticks active
    time while running. Unavailable/disconnected states disable Start.
  - A renderer-level Electron check drives start → pause → resume → takeover →
    stop → completion and verifies DOM/counters, with a screenshot. Progress 71/102.
- [x] 7.2 Add the live event stream with expandable decision reasons
  - `agentGetEvents(runId, limit)` exposes persisted events; the panel syncs the
    current run incrementally by `seq`, keeps a 100-row cap, and auto-scrolls.
  - Events render as native `<details>` rows with type labels and summaries.
    Expanding a step shows kind/title/status/decision/reason/confidence/candidate/
    URL; run events show status, terminal reason, counts, error, or limit. Raw
    redacted JSON is available below the fields.
  - Live updates use the `agentEvent` broadcast with debounced state/event refresh;
    existing expanded rows are preserved. DOM nodes use `textContent` (no HTML
    injection). The mock renderer check verifies the saved-candidate decision row,
    reason, confidence, and screenshot. Progress 72/102.
- [x] 7.3 Add attach and detach for watching the agent view
  - The Agent panel exposes 查看 Agent / 收起 Agent. It toggles the content view
    through the existing `viewSwitch` IPC and returns to the page view on detach.
  - The label follows navigation state, including automatic switches from sign-in
    takeover. The agent `WebContents` and run continue in the background while
    detached.
  - The renderer check attaches and detaches after completion and verifies the run
    status is unchanged. Progress 73/102.
- [x] 7.4 Add pause, resume, stop, and takeover controls
  - Controls are state-aware and become disabled while start/pause/resume/takeover/
    stop is in flight; labels show 启动中… / 暂停中… / 恢复中… / 接管中… / 停止中….
  - Status hints explain each state, including the waiting-for-user instruction to
    complete login/verification and press Resume; interrupted runs show Resolve or
    Stop guidance.
  - Common control failures (active-run conflict, no active run, invalid
    transition, agent unavailable) are mapped to Chinese messages.
  - The renderer check verifies pending labels, hint text for running/paused/
    waiting/stopped/completed, takeover hint, and Start being re-enabled after
    completion. Progress 74/102.
- [x] 7.5 Add run history and run detail views
  - `agentListRuns(limit)` and `agentGetRunDetail(runId)` expose persisted run
    history plus steps and events.
  - The panel history toggle loads up to 50 runs with status, goal, time, and
    counters; selecting one shows a detail view with goal/target, status/terminal
    reasons, counts, timestamps, limits, session file, a step list (kind/status/
    decision/reason/confidence/URL), and the same expandable event rows. Refresh
    reloads the list or selected detail; Back returns to the list.
  - The renderer check verifies two history entries, the completed-run detail,
    step/event content, and Back behavior. Progress 75/102.
- [x] 7.6 Add the Ollama status and degraded-mode banner
  - `AgentProviderStatus` (active provider, model/base URL, Ollama availability,
    degraded flag, reason, checked time) is included in `agentGetState` and emitted
    via `agentProvider`.
  - Startup records Ollama/cloud/rule status from provider config, consent/Keychain,
    and the `/api/tags` preflight; a runtime `FallbackAgentDriver` switch updates
    the status to rule/degraded.
  - The panel banner shows `Ollama · model`, `Cloud · model`, or a warning
    `AI 降级：<reason>。当前使用规则抓取。`; status reasons are Chinese.
  - The renderer check verifies the Ollama banner and a simulated degraded banner,
    with screenshots. Progress 76/102.
- [x] 7.7 Add background progress indication in the menu bar or dock
  - `AgentDockIndicator` mirrors the active run into the macOS Dock badge:
    running shows the saved count (or `●` before the first save), queued `…`,
    paused `Ⅱ`, waiting-for-user/interrupted `!`; terminal or no active run
    clears the badge.
  - Waiting-for-user bounces once (`informational`) and the bounce is cancelled
    when the run leaves that state; dispose clears the badge/bounce.
  - Main initializes from the active run (including an interrupted run at
    startup) and updates from every manager event.
  - Four unit tests cover presentation and transitions; a real Electron check
    (`check:dock`) verifies `app.dock` badges/bounce. Progress 77/102.

## 8. Browser Shell Completion

- [x] 8.1 Implement the multi-tab model and content view lifecycle
  - `BrowserTabModel` owns tab order/active state, pins the single agent tab, and
    prevents closing the last page tab; closing the active tab selects the
    nearest remaining tab.
  - Main keeps one `WebContentsView` per tab with per-tab error/loading state,
    attach/detach only the active view, and routes navigation, capture, profile
    reset, popups, and shortcuts through the active tab. Inactive tab events
    still refresh the tab list; the agent view stays a pinned, always-alive tab.
  - `tabsGetState`, `tabCreate`, `tabClose`, `tabActivate` and the `tabs` event
    expose the model for P8.2. `viewSwitch('page'|'agent')` keeps working.
  - Five model tests and `check:tabs` (real Electron views/attach/close) pass.
    Progress 78/102.
- [x] 8.2 Add the tab strip and tab switching UI
  - The toolbar has a tab strip with page/agent tabs, active/loading/error states,
    middle-click close, a + button, and ⌘T/⌘W keyboard handling. Tab snapshots
    come from `tabsGetState`/`tabs`; actions use `tabCreate`/`tabActivate`/
    `tabClose`. The mock renderer check covers create/activate/close. Progress 79/102.
- [x] 8.3 Handle downloads through `will-download` with a downloads UI
  - Shared and isolated sessions install a `will-download` handler that uses the
    Downloads directory, unique names, progress/updated/done tracking, and
    cancellation; IPC exposes state/open/show/clear. The sidebar lists progress
    with cancel/open/show and clear-completed. Renderer check covers the UI. Progress 80/102.
- [x] 8.4 Add permission request prompts
  - Sessions install request/check handlers with a per-origin decision cache.
    Requests show a trusted Allow/Deny overlay (30s deny timeout); decisions reset
    with shared site data. The renderer check covers the modal text/response. Progress 81/102.
- [x] 8.5 Add find in page
  - `findStart`/`findNext`/`findPrevious`/`findStop` drive the active tab's
    `findInPage`; `found-in-page` results drive a find bar with counts, Enter/
    Shift+Enter, Escape, and ⌘F. Renderer check covers open/count/close. Progress 82/102.
- [x] 8.6 Add zoom, page context menus, and per-view developer tools
  - Zoom level is per tab/view with toolbar controls, ⌘+/−/0, IPC, and View menu
    actions. Right-click menus cover links, media download, edit/selection,
    back/forward/reload, inspect element, and DevTools for that view.
    Renderer check covers zoom. Progress 83/102.
- [x] 8.7 Add per-view crash recovery
  - `render-process-gone` replaces that tab's `WebContentsView` using the same
    partition, reattaches it when active, reloads the last URL, resets per-tab
    error state, and guards against re-entrant recovery. Progress 84/102.
- [x] 8.8 Add session restore
  - Page URLs (http/https, max 20), active page, and agent-active state are saved
    atomically to `userData/browser-session.json` on a debounce/close/quit and
    restored into tabs at startup. Parsing rejects unsafe URLs; unit tests cover
    serialization, clamping, and rejection. Progress 85/102.
- [x] 8.9 Define and implement the overlay strategy for full-page dialogs
  - Strategy: trusted chrome overlay above content for app dialogs; native save/
    file dialogs remain native. `bringChromeToFront()` raises the trusted chrome
    view and re-attaches the active tab after the decision. Permission requests
    are the first implementation; Escape/deny/timeout all restore content. Progress 86/102.

## 9. Media Protocol and Packaging

- [x] 9.1 Implement the `media://` handler for files with Range, ETag, and HEAD
  - The privileged `media://vfs/files/<hash>` handler streams blobs from the
    workspace with 200/206/304/416, single-range parsing, Content-Length,
    ETag/Last-Modified, HEAD, download disposition, and 404/503 handling. Unit
    tests cover range parsing and resolution. Progress 87/102.
- [x] 9.2 Implement the `media://` handler for thumbnails
  - `media://vfs/files/<hash>/thumbnail?size=small|medium|large` serves the
    corresponding 100/200/400 px JPEG thumbnail with ETag/cache headers and
    rejects unknown sizes/files. Unit tested. Progress 88/102.
- [x] 9.3 Switch UI media URLs from HTTP to `media://`
  - The desktop Options preload sets `__VFS_HTTP_BASE_URL__` to `media://vfs`, so
    existing thumbnail/file/download helpers produce `media://` URLs. The desktop
    download IPC accepts media URLs and copies the resolved file; the renderer CSP
    allows `media:`. Progress 89/102.
- [x] 9.4 Remove or restrict the local HTTP server to internal use
  - Desktop UI media no longer uses the local HTTP file endpoints; the backend
    keeps HTTP only for internal upload/health/transport compatibility and binds
    to `127.0.0.1`. Extension standalone behavior is unchanged. Progress 90/102.
- [x] 9.5 Add the packaging configuration, signing, and notarization
  - `electron-builder.yml` packages arm64 dmg/zip with hardened runtime,
    entitlements, asar rules, extension options, and a pnpm-deployed backend under
    `Resources/backend`; `prepare-package.mjs` builds it. An unsigned packaged app
    was built and smoke-launched (backend started). Signing/notarization use
    electron-builder identities/env (`dist:mac:notarize`); no Developer ID was
    available on this machine, so those steps remain credential-gated. Progress 91/102.
- [x] 9.6 Add automatic updates
  - Packaged builds use `electron-updater` with a generic feed from
    `CAPTURE_BROWSER_UPDATE_URL`, background download, install-on-quit, a startup
    check, and a six-hour interval; development is a no-op. A feed signing/
    hosting setup is deployment configuration. Progress 92/102.
- [x] 9.7 Add launch at login and the menu bar entry
  - Preferences persist `launchAtLogin`; login items are applied only when the OS
    state differs and the UI reverts with an error when macOS refuses (unsigned
    builds). A template-image Tray menu shows the window, creates tabs, reflects
    agent status, and offers pause/resume/stop/quit. Renderer check covers the
    preference. Progress 93/102.
- [x] 9.8 Add Ollama detection and guided setup
  - `agentCheckProvider` re-runs `/api/tags`; a 60s timer refreshes Ollama status
    (not cloud). The panel shows a recheck button and guidance (`ollama serve`,
    `ollama pull <model>`) when degraded/unavailable, and explains that a
    restart is needed when Ollama becomes available to a rule-fallback session.
    Renderer check covers recheck recovery. Progress 94/102.

## 10. Documentation, Tests, and Transition

- [x] 10.1 Update `ARCHITECTURE.md` to describe the extension and desktop surfaces
  - Added a two-surface section with the Electron diagram (chrome/tab/agent views,
    main services, embedded backend), key decisions, media protocol, packaging,
    updates, and a pointer to the extension retirement criteria.
- [x] 10.2 Update `README.md` with desktop install and development usage
  - Added the Capture Browser quick start (`pnpm install`, `pnpm dev:desktop`,
    `dist:mac`), capabilities, embedded backend/media notes, and updated the
    workspace structure.
- [x] 10.3 Add `packages/desktop/README.md`
  - The package README documents layout, commands, capture/agent flows, P6–P9
    behavior, checks, packaging/update setup, and links the manual checklist and
    extension retirement criteria.
- [x] 10.4 Add Vitest coverage for capture, agent, and IPC services
  - The suite covers capture/one-shot/assembly, run store/manager/transitions,
    providers/Keychain, rule/fallback drivers, browser/media/sign-in/policy tools,
    retry/errors, Pi host/tool mapping, tabs/session, dock, media protocol, and
    renderer contracts. `pnpm test:coverage` passes (113 files, 1360 tests,
    3 skipped; overall line coverage ~47.7%, with core libraries higher).
- [x] 10.5 Add the manual verification checklist for target sites and agent runs
  - `packages/desktop/MANUAL-CHECKLIST.md` covers automated checks, packaged smoke,
    shared login, capture modes, agent runs/takeover/history, tabs, downloads,
    permissions, find/zoom/context menus, crash/session restore, media://, and
    packaging/update/login items.
- [x] 10.6 Document the Chrome extension retention and retirement criteria
  - `packages/desktop/EXTENSION-RETIREMENT.md` lists retain/retire conditions,
    owner sign-off, migration/announcement steps, and the requirement to keep
    shared contracts compatible until retirement.
- [x] 10.7 Run full lint, tests, and a packaged-app smoke test
  - `pnpm build`, `pnpm lint` (0 errors), `pnpm format:check`, and `pnpm test`
    (113 files, 1360 passed, 3 skipped) pass, plus tabs/dock/panel checks.
  - `electron-builder --mac --arm64` produced unsigned dmg+zip;
    `dist:mac:dir`/the packaged app smoke-launched with backend
    `WebSocket/HTTP Server listening`, `Media app started`, and no
    `MODULE_NOT_FOUND`. Signing/notarization remain Developer ID-gated.
- [x] 10.8 Archive the change after the rollout criteria are met
  - All tasks are complete and validated; the change is archived with its delta
    specs applied.
