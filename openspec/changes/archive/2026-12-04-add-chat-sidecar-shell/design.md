## Context

The Copilot chat currently renders as a fixed 360px column inside the trusted chrome renderer (`packages/ui/src/shell/Shell.tsx` → `ChatPanel` → `CopilotApp`). The desktop host is a `BaseWindow` with a `WebContentsView` for the chrome UI, page-tab views, section views, a capture overlay, and an omnibox overlay; `packages/desktop/src/window/layout.ts` always reserves `CHAT_WIDTH = 360` for the chat. The chat backend is a tools-disabled `PiChatService` over a single `ChatStore` thread (`threadId = 'main'`), while `CopilotManager`/`AgentRunManager` exist but are not wired to the chat UI. The chat surface uses Ant Design X bubbles/sender with a dark Ant Design theme.

This change replaces the in-window column with a native sidecar window that tucks behind the main window when closed and slides out when opened, adds a docked 400px presentation for fullscreen and constrained screen space, and rebuilds the chat surface as a paper-themed custom UI with threads, a tool timeline, an approval-card shell, and a single-row composer. Tool execution and approval enforcement remain out of scope.

## Goals / Non-Goals

**Goals:**

- Chat is a first-class right-side surface that does not steal page width while floating.
- Native window behavior: z-order below the main window, ~380ms slide, native follow on move, height synchronization.
- One authoritative chat renderer that looks continuous across floating and docked presentations.
- Paper-themed surface with exact typography/spacing from the design brief: 8/10 header, 13px/8px messages, right user bubble, full-width assistant text, collapsible tool timeline, approval card shell, borderless composer with permission mode and model dropdown, 360px history drawer.
- Persistent conversation threads with pinning and recency grouping.
- Safe fallbacks: JS window ordering when the native addon is missing; docked presentation on non-macOS and when screen space is insufficient; two live renderers if a view cannot be reparented.

**Non-Goals:**

- Enabling Copilot tool execution or wiring `CopilotManager` into the chat send path.
- Approval request/resume backend behavior and permission-mode enforcement. The card and mode control are UI + persistence only.
- Changing the agent run model, tool policy, or media capture behavior.
- Multi-window browsing, tabs inside the chat, or chat-wide search.

## Decisions

### D1. Build the chat host as `BaseWindow` + `WebContentsView`

The sidecar is a frameless `BaseWindow` containing one `WebContentsView` loaded with a new trusted `chat.html`. This mirrors the main window's architecture and keeps one view that can, in principle, be moved into the main window's `contentView` for docked mode. A `BrowserWindow` would hide its internal web contents view and make reparenting impossible.

Alternative: `BrowserWindow` with `parent` — simpler but closes the door on view migration and duplicates hardening/loading paths.

### D2. Native addon for ordering and animation, with a JS fallback

Electron only exposes `setParentWindow` (macOS child windows ordered above) and `setBounds(bounds, animate)` with a system-controlled duration. The addon (`packages/desktop/native/window-order/`) uses N-API and AppKit:

- `orderBelow(parentHandle, childHandle)` → `[parent addChildWindow:child ordered:NSWindowOrderingModeBelow]`
- `detach(parentHandle, childHandle)` → `removeChildWindow:`
- `animateFrame(handle, rect, durationMs)` → `NSAnimationContext` + `animator` proxy, ease-in-out
- `setFrame(handle, rect)` → immediate frame set, used when interrupting an animation
- `isSupported()`

`getNativeWindowHandle()` returns an `NSView*`; `[(NSView *)h window]` yields the `NSWindow`. N-API is ABI-stable, so unlike `better-sqlite3-electron` it does not need `electron-rebuild`.

Spike `packages/desktop/spike/chat-host/order.cjs` (2026-12-04) verified on macOS: `addChildWindow:ordered:NSWindowBelow` puts the chat window behind the main window (AppKit front-to-back order and screenshot checked), it follows the parent on move, a 380ms `NSAnimationContext` slide measured ~362ms, a second `animateFrame` replaces the in-flight one, and `setFrame` cancels it. Interruption must be a **zero-duration animator** `setFrame` — a plain `setFrame:` is overridden by the running animator animation. The ObjC enum constant is `NSWindowBelow` (the `NSWindowOrderingModeBelow` spelling is not available in the macOS 27 SDK).

The addon is built by `pnpm build:native` and wired into `build` and `dev:electron`. `electron-builder.yml` adds `native/**` to `files` and `native/**/*.node` to `asarUnpack`. A loader (`window-order.ts`) reports `native | js`; on failure it logs and uses the fallback: sibling windows with `main.moveTop()` on chat show/move/focus plus `setBounds(..., true)` (~200ms). Non-macOS returns no native backend and always uses docked mode.

Alternatives considered: `objc` npm package (stale, arm64/Electron risk), `koffi` FFI (fragile Objective-C dispatch), `main.moveTop()` only (1-frame flicker, no duration control). The addon is ~100 lines and fits the existing native-module pattern.

### D3. One presentation state machine: `off | floating | docked`

`packages/desktop/src/window/layout.ts` gains `chatDock` and a `chatRect`. A coordinator in `main.ts` decides:

- `docked` when `win.isFullScreen()` or `workArea.right - mainBounds.right < 380` (open position would exceed the display).
- `floating` otherwise when the chat is open.
- `off` when the chat is closed.

In docking, a 400px `WebContentsView` is attached to the main window; `computeLayout` reserves 400px for page and section content and repositions the capture panel immediately left of the dock. In floating mode content reserves nothing and the capture panel extends to the window's right edge.

Geometry: floating open `x = mainRight - 28`, closed `x = mainRight - 400`, width 400, `y = mainBounds.y`, height = main content height. The 28px overlap plus the chat window's 28px left content inset means controls never hide under the main window. The chat window uses `roundedCorners: true`, opaque background, no frame, `resizable/movable/minimizable/maximizable/fullscreenable: false`, `show: false`.

Docked mode is instant (no width animation): `WebContentsView.setBounds` has no animation, and the brief only requires the native slide for the window.

### D4. Renderer continuity: reparent the view (spike-verified)

On switching presentations, move the chat view:

```ts
fromWin.contentView.removeChildView(chatView);
toWin.contentView.addChildView(chatView);
chatView.setBounds(next);
```

Spike `packages/desktop/spike/chat-host/reparent.cjs` (2026-12-04, Electron 43.8.13, macOS arm64) verified this is viable: after the move the view still composites inside the main window (screenshot-checked), `document.hasFocus()` is true, synthetic key input lands in a focused `<input>`, detached DevTools opens, and the view survives destroying the original host window. IME was not automated; it is on the manual checklist because the `webContents` (and its input context) is preserved across the move.

Decision: reuse the single chat renderer for both presentations ("no reload" is literal). The two-live-renderer `chatUiState` fallback stays documented in the spec as a conditional but is not implemented.

### D5. Custom paper surface instead of Ant Design X bubbles/sender

The design's exact paddings, full-width assistant text, auto-collapsing timeline, and `details`-based approval card conflict with `@ant-design/x` `Bubble`/`Sender` defaults and token overrides. The surface is rebuilt with React + plain CSS in `packages/ui/src/chat` (Ant Design primitives such as Dropdown/Popover/Tooltip may be used). The paper palette lives in a chat-scoped token file:

```
--chat-canvas: #F1EDE6;  --chat-card: #FAF8F3;  --chat-ink: #2C2823;
--chat-muted: #8A8175;   --chat-line: #E5DFD4;  --chat-primary: #2E2A25;
--chat-allow: #2F855A;   --chat-deny: #C53030;
```

The chat page uses its own Ant Design `ConfigProvider` light theme with these tokens; other pages keep `DESKTOP_THEME`.

Timeline grouping is per turn (`ChatTurnView.tools`). The group's default expansion is derived from turn status; a user toggle records an explicit override per group so terminal transitions do not override it. The approval card reads a reserved `pendingApproval` field; with no producer in this change it renders nothing.

### D6. Threads in `ChatStore`, grouping in the renderer

`agent-runs.db` already has `chat_threads`. Add a schema v5 migration with `pinned INTEGER NOT NULL DEFAULT 0` (the store already uses `PRAGMA user_version`). Extend `ChatStore`/`AgentRunStore` with `listChatThreads()` (summary: id, title, updatedAt, pinned), `createChatThread()`, `renameChatThread()`, `pinChatThread()`, and thread-scoped snapshots. `ChatStore` becomes per-active-thread instead of a fixed `'main'` id; the active thread id persists in app preferences.

Grouping is computed in the renderer from the thread summary list using local calendar boundaries (今天 / 昨天 / 7 天 / 更早), pinned excluded from recency groups. This keeps DST/time-zone logic out of SQL.

### D7. Chat IPC is a separate trust gate

The chat host is added to Copilot broadcasts but NOT to the broad `isTrusted` gate used by navigation/pages. Chat handlers (`copilotGetState/Send/Control`, thread CRUD, model list/select, `chatUiState`) use a new `isChatTrusted(event)` that accepts the chat host plus existing trusted UI senders. Non-chat handlers keep rejecting the chat host. The chat view denies popups and external navigation.

### D8. Model dropdown and permission mode are conversational shell features

- `copilotListModels` reads Ollama `/api/tags` (already used for availability checks) and returns model names plus the current model.
- `copilotSetModel` persists the selection in app preferences. A `createChatService(modelId)` factory is extracted from the startup wiring; when the user switches models and no turn is running, the service is recreated before the next send. If a turn is running, the new model applies after that turn ends.
- Permission mode (自动 / 询问 / 完全) is persisted globally. It has no enforcement in this change; the value is surfaced in `CopilotState` and rendered by the composer. A later execution change consumes it.

### D9. Animation interruption without a jump

`NSAnimationContext` does not expose the in-flight frame, so the main process tracks each open/close animation's start time, duration, and endpoints, and computes the current eased frame in JS. If a toggle arrives mid-animation, it calls `setFrame(currentImmediate)` then starts the opposite animation from there. `getBounds()` is not trusted mid-animation.

### D10. Follow and resize rules

- Move: native child follow; JS does nothing on `move` (fallback mode syncs manually).
- Resize: on `resize`, recompute height and x anchor with no animation; re-evaluate the floating/docked threshold.
- Display: recompute on `display-metrics-changed` and `moved` to another display; clamp against `screen.getDisplayMatching(mainBounds)`.
- Fullscreen: `enter-full-screen` → hide sidecar, detach, mount dock; `leave-full-screen` → unmount dock, reattach, restore open/closed.
- Teardown: main `closed` closes the chat host and removes listeners.

## Risks / Trade-offs

- **Undocumented view reparenting** → Spike first; fallback to two live renderers with a visible-host gate. The UI state sync channel is built either way.
- **Native addon packaging/signing** → Add `native/**` to `files` and `asarUnpack`; extend `check:native`; keep a runtime loader with a JS fallback so a missing addon never blocks startup. Notarization is currently off; nested Mach-O signing must be verified when it is enabled.
- **Z-order flicker in fallback mode** → Call `moveTop()` before showing the chat; accept a possible single-frame flash. Native mode avoids this.
- **Window shadow leakage near the main window edge** → Hide the window after the close animation; never leave the closed window visible.
- **Screen-edge docking surprises** → Document the 380px threshold and use docked mode as the single fallback for fullscreen, edge, and non-macOS, so users never see an off-screen chat.
- **Two renderers double memory** → Only in the fallback path; the inactive renderer is a normal-sized chat page and can be destroyed on idle if needed.
- **Thread migration** → Schema v5 is additive (`pinned` default 0); existing `'main'` thread remains valid and becomes the restored active thread.
- **Model switch races** → Apply only between turns; never rebuild the service mid-stream.
- **Approval UI without data** → The card is inert until the execution change produces `pendingApproval`; tests assert absence by default.

## Migration Plan

1. Ship the chat page and surface alongside the existing column behind a hidden rollback: keep `ChatPanel` mountable until the new host is verified, then remove `#sidebar` from `Shell.tsx` and the `chat-open` CSS.
2. Add schema v5 (`pinned` default 0); existing chats keep working; active thread defaults to the existing `'main'` thread.
3. Add the native addon with a runtime fallback; if it fails, the app still ships with the JS path.
4. Rollback: revert the shell mount and layout reservation; the new chat page and thread data are additive and can remain dormant.

## Open Questions

- Should the floating sidecar follow the main window onto a different display or stay on its original display? (Assumed: follow the main window's display.)
- Should the red dot indicate "closed" only, or also unread activity while closed? (Assumed: closed state only, per the brief.)
- Should the history drawer support delete/archive in this change? (Assumed: no; threads are created, switched, renamed, and pinned only.)
