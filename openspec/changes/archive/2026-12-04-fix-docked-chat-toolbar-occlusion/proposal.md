# Fix Docked Chat Covering the Home Toolbar

## Why

When the chat is docked — native fullscreen, or less than 380px of screen room to the right of the window — the chat `WebContentsView` is attached above the chrome view and starts at 44px, while the Home toolbar row still spans to the window's right edge. The docked chat column therefore covers the trailing 400px of the address row: the right part of the address field, the 打开 button, the zoom controls, and the Capture toggle are painted beneath the chat and cannot be clicked until the chat is collapsed.

## What Changes

- While the chat is docked, the Home toolbar row ends at the docked chat column's left edge instead of the window's right edge.
- The chrome UI derives the inset from the already-broadcast `panels.chatDock` state (body class plus a dock-width CSS variable); the main-process layout (`chatRect`, content bounds, capture panel) stays unchanged.
- When the chat floats or closes, the toolbar row extends to the window's right edge again.
- The title band stays full-width in every presentation (drag region, tabs, Chat toggle are unaffected).

## Capabilities

### New Capabilities

<!-- none -->

### Modified Capabilities

- `desktop-window-chrome`: the "Chrome layout above content" requirement gains the rule that the Home toolbar never renders beneath a docked chat column, plus scenarios for the unobstructed toolbar and for the toolbar's trailing edge following the dock.

## Impact

- `packages/ui/src/shell/Shell.tsx`: mirror `panels.chatDock` onto `document.body` (`chat-docked` body class).
- `packages/ui/src/styles/shell.css`: trailing inset for `#toolbar` driven by a dock-width CSS variable.
- `packages/desktop/MANUAL-CHECKLIST.md`: manual regression item for toolbar access in the docked presentation.
- No main-process layout, IPC, or storage contract changes; omnibox overlay placement already follows the address field rectangle, so it inherits the inset automatically.
