# Fix Floating Chat Content Height

## Why

In the floating sidecar the chat window matches the main window's height, but the embedded `WebContentsView` stays at its creation size (400×600). Whenever the main window is taller than 600px the renderer viewport is shorter than the window, so the composer floats mid-window with a blank canvas band beneath it — the input box never appears flush to the bottom.

## What Changes

- Size the floating chat `WebContentsView` to the chat window's content area, not just its initial 400×600 frame.
- Keep the view height synchronized when the main window is resized, when the window is re-shown, and when the chat returns from the docked presentation.
- Leave the docked presentation untouched: it already sizes the view through the layout `chatRect`.
- Add a manual regression check: in floating mode the composer card sits flush against the window's bottom edge at any main-window height.

## Capabilities

### New Capabilities

<!-- none -->

### Modified Capabilities

- `desktop-chat-sidecar`: adds a requirement that the chat content view fills the sidecar window's content area so the composer stays anchored to the bottom edge in the floating presentation.

## Impact

- `packages/desktop/src/chat-host/chat-window.ts`: view-bounds synchronization for the floating presentation.
- `packages/desktop/MANUAL-CHECKLIST.md`: new manual verification item.
- No IPC, renderer, or storage contract changes; docked mode and the follow-on-move behavior are unaffected.
