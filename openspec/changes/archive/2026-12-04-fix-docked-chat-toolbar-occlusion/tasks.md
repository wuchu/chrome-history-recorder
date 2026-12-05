## 1. Chrome UI inset

- [x] 1.1 In `packages/ui/src/shell/Shell.tsx`, extend the body-class effect: toggle `chat-docked` on `document.body` when `panels.chatDock === 'docked'`, remove it for `floating` and `off`; include `panels.chatDock` in the effect dependencies.
- [x] 1.2 In `packages/ui/src/styles/shell.css`, define `--chat-dock-width: 0px` on `body`, override to `400px` under `body.chat-docked` (comment: must match `CHAT_DOCK_WIDTH` in `packages/desktop/src/window/layout.ts`), and set `#toolbar { right: var(--chat-dock-width); }`.
- [x] 1.3 Confirm the title band, navigation rail, error toast, and section views are not inset by the new variable; only the Home toolbar row ends at the dock edge.

## 2. Verification

- [x] 2.1 Enter native fullscreen on Home so the chat docks: the address field, 打开, zoom controls, and Capture toggle are fully visible and clickable; focusing the address field still opens the omnibox overlay below the inset field.
- [x] 2.2 Toggle the chat closed while docked: the toolbar expands to the window's right edge; reopen: it insets to the chat column again, with no persistent overlap.
- [x] 2.3 Windowed mode with ≥ 380px of room to the right (floating sidecar): the toolbar spans to the window's right edge and is unchanged.
- [x] 2.4 Docked chat plus open Capture panel: the panel remains immediately left of the chat column and the toolbar's trailing edge meets the chat column's left edge.
- [x] 2.5 Resize the window in docked mode and collapse/expand the rail: the toolbar trailing edge keeps tracking the dock.
- [x] 2.6 Run `pnpm lint`, `pnpm test`, and `pnpm build:ui`; add and complete the docked-toolbar item in `packages/desktop/MANUAL-CHECKLIST.md`.
