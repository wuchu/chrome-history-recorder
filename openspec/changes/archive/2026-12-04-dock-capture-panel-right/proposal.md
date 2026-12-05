## Why

The Home capture panel currently sits as a 200px overlay across the bottom of the page content. It hides the lower part of the web page, cannot show a taller activity log, and does not match the right-side working-surface layout used by the Chat column. A persistent right-side dock keeps the page fully visible and gives the capture controls and log a full-height column.

## What Changes

- Move the Home capture panel from a bottom overlay to a right-side dock, fixed at 320px wide and spanning the full content height (from the bottom of the address bar to the window bottom).
- The capture panel sits immediately left of the Chat column when Chat is open, and against the window's right edge when Chat is closed.
- The Home content view SHALL shrink by the panel width while the panel is open and expand back when it closes.
- The panel remains Home-only: it hides on other destinations and the page returns to full width.
- The existing Capture toggle, open/closed persistence, and stacking rules (above the page view, below permission/confirm modals) stay unchanged.
- Restyle the capture panel page for a vertical column: left border instead of top border, full-height body, and a log region that can grow instead of being capped at 70px.
- Update the affected spec requirements from "bottom overlay without resizing" to "right dock that resizes".

## Capabilities

### New Capabilities

- None.

### Modified Capabilities

- `desktop-browser-shell`: The "Collapsible side and bottom panels" requirement changes to a right-side Capture panel that resizes the Home content view and never overlaps Chat.
- `desktop-global-navigation`: The "Home owns the browser" requirement changes the bottom capture panel to a right-side capture panel in its wording and scenarios.
- `desktop-window-chrome`: The resize scenario changes wording from capture-overlay bounds to capture-panel bounds; layout rules are otherwise recomputed from the same source.

## Impact

- `packages/desktop/src/window/layout.ts`: replace `CAPTURE_HEIGHT` with `CAPTURE_WIDTH = 320`, make `computeLayout` subtract the dock width on Home, and right-anchor `computeCaptureOverlay`.
- `packages/desktop/test/layout.test.ts`: rewrite the capture panel expectations for right anchoring and content resizing.
- `packages/ui/src/styles/shell.css`: vertical capture panel styling for the standalone `capture.html` page.
- `openspec/specs/desktop-browser-shell/spec.md`, `openspec/specs/desktop-global-navigation/spec.md`, `openspec/specs/desktop-window-chrome/spec.md`: spec deltas.
- No IPC, preload, preference schema, or capture pipeline changes; `captureOpen` is already persisted.
