## 1. App Tab Infrastructure

- [x] 1.1 Replace `BrowserTabKind`'s unused agent branch with `page | app`; add `appRoute` and route metadata to tab runtime/state.
- [x] 1.2 Add a route registry (`library`, `settings`, `downloads`) with titles, URLs, trusted preload, partition, and singleton rules.
- [x] 1.3 Implement `openAppTab(route)` that creates or focuses the singleton app tab, activates it, and returns a tab snapshot.
- [x] 1.4 Configure app-tab `WebContentsView`s with the trusted preload/partition, route allowlist, popup denial, and no untrusted page hardening/navigation handlers.
- [x] 1.5 Implement app-tab close/destroy, detached-state retention, and user-only close rules; keep app tabs out of browser session restore.
- [x] 1.6 Update tab snapshots/titles/icons so app tabs render distinctly (`媒体库`, `设置`, `下载`) in the tab strip.

## 2. Remove Secondary Windows

- [x] 2.1 Delete `optionsWindow`, `libraryWindow`, `openOptionsWindow`, and `openFallbackLibraryWindow`; route `openLibrary` and menu/action paths through `openAppTab('library')`.
- [x] 2.2 Update `isTrusted` to accept trusted app-tab webContents and chrome UI only; page tabs remain untrusted.
- [x] 2.3 Route backend/capture/download broadcasts to app tabs that need them; remove BrowserWindow broadcast loops.
- [x] 2.4 Handle a missing built Options UI with an in-app error or local fallback app page instead of a second window.
- [x] 2.5 Add the trusted downloads app page using the existing download IPC and open it through the route registry.
- [x] 2.6 Verify native save/file dialogs still work without BrowserWindow parents and DevTools remains the documented exception.

## 3. Dynamic Layout and Panels

- [x] 3.1 Extend `computeLayout` with `chatOpen`/`captureOpen` options, `CHAT_WIDTH`, `CAPTURE_HEIGHT`, and clamped content bounds.
- [x] 3.2 Add panel state to app preferences (chat open default, capture collapsed default) and apply/persist it across restarts.
- [x] 3.3 Add a global top-right toggle group for Chat and Capture with active states/tooltips; both call `layout()` and broadcast state.
- [x] 3.4 Update the renderer CSS/layout so the right panel and bottom panel occupy their regions without overlapping content.
- [x] 3.5 Add unit tests for all panel combinations, tiny windows, fractional sizes, and persistence defaults.

## 4. Chat-Only Right Panel

- [x] 4.1 Remove the sidebar 捕获/下载/设置 secondary tabs and their panel-switching logic.
- [x] 4.2 Keep Copilot as the only right-panel content: context chip, conversation, compact status strip, composer, and panel toggle awareness.
- [x] 4.3 Compact tool activity into one-line expandable rows; keep legacy-run on-demand cards but avoid a log-first layout.
- [x] 4.4 Keep chat available across page/app tab switches and when the Chat panel is collapsed/expanded.

## 5. Bottom Capture Panel

- [x] 5.1 Move capture state/counters, start/stop, video mode, gap fill, scan/save shortcuts, candidate strip, and recent events into a bottom panel.
- [x] 5.2 Bind the panel to the active page tab; show “当前标签不是网页” and disable controls for app tabs.
- [x] 5.3 Ensure collapsing/expanding the panel does not stop capture and leaves page state intact.
- [x] 5.4 Keep capture events/counters in sync with the existing capture service broadcasts.

## 6. App Tabs and AI Boundaries

- [x] 6.1 Filter `tabs_list/open/activate/close` to page tabs only; app tabs cannot be targeted by AI.
- [x] 6.2 Resolve browser/media tool targets to an explicit page-tab ID, the active page tab, or the last active page tab when an app tab is active; return a structured choose-page error when none exists.
- [x] 6.3 Update chat context to show app-tab state and the page tab AI will target.
- [x] 6.4 Make the address bar read-only for app tabs and ensure URL submission while an app tab is active opens a page tab.
- [x] 6.5 Exclude app tabs from capture/sign-in monitors, `lastPageTabId` updates, and browser-session persistence.

## 7. Verification

- [x] 7.1 Add unit tests for app-tab route singletons, trusted sender checks, app-tab exclusion from AI tools, and session restore.
- [x] 7.2 Add renderer checks for app tab open/focus, chat-only sidebar, bottom panel default/collapse, and top-right toggles.
- [x] 7.3 Add an Electron check for a trusted app tab (Options route) and a page tab activating/detaching correctly.
- [x] 7.4 Run full build, lint, format, tests, renderer/tab/dock checks, and OpenSpec validation.
- [x] 7.5 Build and smoke-launch the unsigned packaged app; verify no BrowserWindow surfaces, backend/app tabs load, and chat/capture panel toggles work.
  - arm64 dmg+zip built; packaged app opened `options://...#library` as an app tab,
    toggled the capture panel, and logged `Media app started` with no module errors.
- [x] 7.6 Update ARCHITECTURE/README/desktop README/manual checklist for the single-window app-tab and panel model.
