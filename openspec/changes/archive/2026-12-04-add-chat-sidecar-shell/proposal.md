## Why

The Copilot chat currently lives as a fixed 360px column inside the trusted chrome renderer, permanently shrinking the page, styled as another dark Ant Design island, and limited to one conversation with a tools-disabled composer. A dedicated right-side sidecar window with a warm paper surface makes the chat a first-class workspace that does not steal browsing width, and gives the upcoming execution/approval work a proper surface to grow into.

## What Changes

- Move the chat out of the chrome renderer into a native **chat sidecar window** (macOS): frameless, opaque, 400px wide, attached below the main window, following its move and height. Closed position is tucked behind the main window's right edge; opening slides out ~380ms natively. The title-band toggle stays and shows a red dot only while closed.
- Add a small **N-API native addon** exposing `orderBelow`, `detach`, and duration-controlled `animateFrame` (NSAnimationContext), with a JS `moveTop`/`setBounds(..., true)` fallback when the addon is unavailable.
- Add a **docked mode** for native fullscreen and for cases with insufficient screen space beside the main window: a 400px chat `WebContentsView` inside the main window, with page content reserving 400px on the right. The chat renderer moves between window and view without a visible reload (native view reparent when supported, otherwise two live renderers with synced UI state).
- Replace the chat surface with a **warm-gray paper theme**: 8/10 header (title, new conversation, history), 360px history drawer grouped by pinned / today / yesterday / last 7 days / earlier, 13px message list with 8px padding, right-aligned user bubbles (8/10 padding), full-width zero-padding assistant text, collapsible tool timeline ("运行了 N 个工具", expanded while running, auto-collapsed when finished, single-row status icon + tool + first argument line), and an approval card shell showing title/source/tool name with arguments in a closed `details` and solid-green allow / red deny actions.
- Replace the composer with a **borderless bottom row**: permission mode (自动/询问/完全) on the left, model dropdown and a 22×22 solid primary circular send/stop button (12px icon, same size) on the right.
- Make **conversation threads first-class**: list, create, switch, rename, pin, per-thread messages/turns, recency grouping, and persistence across restarts.
- **BREAKING (internal)**: the chrome renderer no longer mounts `ChatPanel` / `#sidebar`, and windowed page content no longer subtracts 360px. Chat IPC gains chat-window trust and broadcast, and a chat page entry is added to the Vite build.
- **Out of scope**: enabling Copilot tool execution, approval request/resume backend behavior, and permission-mode enforcement. The timeline and approval card render only when such data exists; a later change wires the producer.

## Capabilities

### New Capabilities

- `desktop-chat-sidecar`: Native sidecar window lifecycle, z-order below the main window, follow/sync, 380ms open/close animation, docked fullscreen/screen-edge mode, native addon and JS fallback, toggle and closed-state indicator, IPC trust/broadcast.
- `desktop-chat-surface`: Paper-themed chat UI — header, message list, user/assistant message presentation, collapsible tool timeline, approval card shell, composer (permission mode, model dropdown, circular send/stop), history drawer presentation, empty/streaming/error states, and test hooks.
- `desktop-chat-threads`: Persistent conversation threads with list/create/switch/rename/pin, per-thread messages and turns, recency grouping, and restore on launch.

### Modified Capabilities

- `desktop-browser-shell`: Window composition changes from one window with a chat column to a main window plus a chat sidecar; windowed content is full width; chat toggle now controls the sidecar; capture panel layout no longer reserves chat width in floating mode and sits left of the dock in docked mode.
- `desktop-browser-copilot`: The global chat panel becomes a sidecar available across destinations; chat turns/messages become per-thread; tool activity presentation becomes the collapsible timeline; assistant replies render as full-width text instead of bubbles.
- `desktop-copilot-react-island`: The Copilot React app moves to its own trusted renderer page/window instead of the chrome column; the custom paper surface replaces the Ant Design X bubble/sender presentation; state ownership, local bundle, CSP, and test-hook expectations are retained.
- `desktop-ui-package`: Adds the chat page document to the UI package inventory and permits the chat page's paper (light) theme while other desktop pages stay dark.

## Impact

- `packages/desktop/src/main.ts`: window creation, chat window lifecycle, fullscreen handling, IPC trust/broadcast, panel state, bounds sync.
- `packages/desktop/src/window/layout.ts`: floating/docked/off modes and content reservation rules.
- `packages/desktop/src/copilot/*`: thread store surface, chat state shape (threads, permission mode, model list), model listing.
- New `packages/desktop/native/window-order/` (N-API), `build:native` script, `check:window-order` script, `electron-builder.yml` `files`/`asarUnpack` entries.
- `packages/ui`: new `pages/chat.html` + Vite entry, rewritten `src/chat` surface, paper theme tokens and styles.
- Tests: `layout`, `chat-store`/threads, IPC contract/trust, native-loader fallback; manual window-behavior checklist.
- No changes to agent tools, run execution, or approval enforcement.
