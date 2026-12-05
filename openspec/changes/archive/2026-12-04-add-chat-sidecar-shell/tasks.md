## 1. Spikes and proofs

- [x] 1.1 Spike: build a throwaway `BaseWindow` + `WebContentsView` harness that calls `removeChildView` on the chat window and `addChildView` on the main window; verify rendering, input focus, IME, devtools, and teardown, and record whether reparenting is viable.
- [x] 1.2 Spike: compile a minimal N-API addon that calls `addChildWindow:ordered:.below` on two `BaseWindow` handles and animates one frame over 380ms; verify z-order, follow-on-move, focus, and exact duration on macOS.
- [x] 1.3 Decide the continuity path from the spike results and record the choice in `design.md` (reparent vs. two live renderers).

## 2. Native window-order addon

- [x] 2.1 Create `packages/desktop/native/window-order/` with `binding.gyp`, `src/window_order.mm`, and N-API exports `orderBelow`, `detach`, `animateFrame`, `setFrame`, `isSupported` (AppKit + QuartzCore).
- [x] 2.2 Add `build:native` to `packages/desktop/package.json` and hook it into `build` and `dev:electron`; skip cleanly on non-macOS.
- [x] 2.3 Add a typed loader `packages/desktop/src/window/window-order.ts` that resolves the unpacked `.node`, reports `native | js`, and logs a fallback reason.
- [x] 2.4 Implement the JS fallback backend (`main.moveTop()` + `setBounds(..., true)`) behind the same interface.
- [x] 2.5 Add `native/**` to `files` and `native/**/*.node` to `asarUnpack` in `electron-builder.yml`.
- [x] 2.6 Extend `scripts/check-native.cjs` to assert the addon loads and exports the expected functions in a packaged-style path.
- [x] 2.7 Add `scripts/check-window-order.cjs` that opens two windows, attaches below, toggles order, and prints the observed z-order and animation timing for the manual checklist.

## 3. Chat threads backend

- [x] 3.1 Add schema v5 migration to `run-store.ts` adding `chat_threads.pinned INTEGER NOT NULL DEFAULT 0` and keeping the existing `'main'` thread valid.
- [x] 3.2 Add thread store methods: `listChatThreads`, `createChatThread`, `renameChatThread`, `pinChatThread`, and thread-scoped message/turn queries.
- [x] 3.3 Refactor `ChatStore` to operate on an active thread id with `switchThread`, and keep `ensureThread` behavior for the default thread.
- [x] 3.4 Derive a single-line thread title from the first user message when no explicit title exists.
- [x] 3.5 Persist the active thread id in app preferences and restore it on launch.
- [x] 3.6 Add IPC handlers and contract types for thread list/create/switch/rename/pin.
- [x] 3.7 Extend `CopilotState` with the active thread summary and a `threads` summary list; include thread id in broadcasts.
- [x] 3.8 Update `pi-chat-service` and `copilot-manager` paths to write into the active thread instead of a hard-coded `'main'`.

## 4. Chat window host

- [x] 4.1 Add `chat.html` to `packages/ui/pages/` and a Vite entry in `packages/ui/vite.config.mts`.
- [x] 4.2 Create `packages/desktop/src/chat-host/chat-window.ts` that builds a frameless opaque `BaseWindow` + `WebContentsView` (400px, rounded corners, non-resizable/movable, `show:false`) and loads the chat page.
- [x] 4.3 Implement floating geometry helpers: open `mainRight - 28`, closed `mainRight - 400`, `y = mainTop`, `height = mainHeight`, with a 28px content inset in the page.
- [x] 4.4 Attach the chat below the main window through the native backend; call `main.moveTop()` in fallback mode on show/move/focus.
- [x] 4.5 Implement open/close with the native animation, hide-after-close, and interrupted-animation handling via `setFrame`.
- [x] 4.6 Synchronize height and x anchor on `resize` and `display-metrics-changed` without animation.
- [x] 4.7 Re-evaluate floating vs. docked on `moved` to another display and on `resize`.
- [x] 4.8 Close the chat host and remove listeners on main window `closed`; deny popups and remote navigation from the chat view.
- [x] 4.9 Restore the persisted open/closed state on launch.

## 5. Docked presentation and mode switching

- [x] 5.1 Extend `window/layout.ts` with `chatDock: 'off' | 'floating' | 'docked'` and a `chatRect`; make page/section content reserve 400px only when docked.
- [x] 5.2 Update `computeCapturePanel` so the capture panel sits left of the dock when docked and extends to the right edge when floating or closed.
- [x] 5.3 Add the docked chat `WebContentsView` and mount/unmount it on `enter-full-screen`/`leave-full-screen`.
- [x] 5.4 Implement the 380px screen-space threshold using `screen.getDisplayMatching` and switch to docked when the open position would exceed the work area.
- [x] 5.5 Implement view reparenting between the floating window and the main window (spike-verified); no two-renderer sync.
- [x] 5.6 Drop the `chatUiState` sync channel (single reparented renderer) and confirm the chat IPC trust gate only needs `isChatTrusted`.
- [x] 5.7 Implement toggle behavior for both presentations and persist the open/closed state.

## 6. IPC trust, state, and composer data

- [x] 6.1 Add `isChatTrusted(event)` and use it for Copilot/thread/model/`chatUiState` handlers; keep the chat host out of the broad `isTrusted` gate used by navigation.
- [x] 6.2 Include the chat host in Copilot state and delta broadcasts, and include thread identity.
- [x] 6.3 Add `copilotListModels` (Ollama `/api/tags`) and `copilotSetModel`; persist the selected model and expose it in `CopilotState`.
- [x] 6.4 Extract a `createChatService(modelId)` factory and recreate the service between turns when the model changes.
- [x] 6.5 Persist the permission mode (自动/询问/完全) in app preferences and expose it in `CopilotState`; render-only, no enforcement.
- [x] 6.6 Reserve a `pendingApproval` field in the chat state for the future execution change; emit nothing yet.

## 7. Paper chat surface

- [x] 7.1 Add the chat token palette and a chat-scoped `ConfigProvider` light theme; keep other pages on `DESKTOP_THEME`.
- [x] 7.2 Rewrite `packages/ui/src/chat` into a host app with header (title / new / history), scroll container, and composer slots.
- [x] 7.3 Implement the header with 8/10 padding and the new-conversation and history controls.
- [x] 7.4 Implement the 360px history drawer with 置顶/今天/昨天/7 天/更早 grouping, thread rows, select-to-switch, click-away close, and empty state.
- [x] 7.5 Implement the message list at 13px with 8px padding: right-aligned user bubbles (8/10 padding) and full-width zero-padding assistant text.
- [x] 7.6 Port streaming/reasoning rendering into the assistant presentation and keep the auto-scroll-at-bottom rule.
- [x] 7.7 Implement the collapsible tool timeline: "运行了 N 个工具" header, running-expanded, terminal auto-collapse with per-group user override, single-line rows, and expanded args/result.
- [x] 7.8 Implement the approval card shell: title/source/tool always visible, closed `details` for arguments, solid-green allow and red deny, hidden when no approval exists.
- [x] 7.9 Implement the borderless composer row: permission-mode control, model dropdown, 22×22 circular solid-primary send/stop with a 12px icon, Enter/Shift+Enter behavior, disabled states.
- [x] 7.10 Implement empty, initializing, send-failure, and bundle-failure states.
- [x] 7.11 Add stable `data-testid` hooks for root, header, drawer, thread rows, messages, timeline, approval card, composer, mode, model, and send/stop.

## 8. Shell integration and removal

- [x] 8.1 Remove the chat column from `Shell.tsx` (`#sidebar`, `ChatPanel` mount) and delete the `chat-open` layout styles.
- [x] 8.2 Keep the title-band Chat toggle, add the closed-state red dot, and wire it to the sidecar coordinator.
- [x] 8.3 Update `panelState`/app preferences so `chatOpen` drives the sidecar/dock instead of the column.
- [x] 8.4 Update the window-chrome `broadcastWindowChrome`/fullscreen notifications so the chat coordinator can react.
- [x] 8.5 Update `layout.test.ts` and IPC contract tests for the new `chatDock` rules and chat sender gate.
- [x] 8.6 Update `desktop-copilot-react-island` renderer checks to load the chat page instead of the shell column.

## 9. Verification

- [x] 9.1 Add unit tests for thread listing/grouping boundaries (today/yesterday/7 days/earlier), pin ordering, and title derivation.
- [x] 9.2 Add unit tests for floating/docked layout math, the 380px threshold, and capture-panel placement.
- [x] 9.3 Add a loader fallback test that simulates a missing native addon.
- [x] 9.4 Manual check: open/close slide, closed-position hiding, shadow, drag-follow, resize sync, and display move under `pnpm dev:desktop:ui`. (Single-display host: move across the 380px work-area threshold was exercised; relocation onto a second display was not.)
- [x] 9.5 Manual check: fullscreen enter/leave, edge-of-screen docking, toggle in both modes, and draft/scroll preservation.
- [x] 9.6 Manual check: 400px framing, 28px inset, header/messages/composer spacing, history drawer grouping, and approval-card absence by default.
- [x] 9.7 Run `pnpm lint`, `pnpm test`, and `pnpm build`; confirm the packaged app includes the chat page and the unpacked addon.
