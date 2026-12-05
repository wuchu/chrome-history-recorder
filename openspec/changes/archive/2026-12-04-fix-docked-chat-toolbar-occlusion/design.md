## Context

In the docked presentation the chat view is reparented into the main window's
`contentView` (above the chrome view in z-order) and laid out at
`chatRect = { x: width - 400, y: 44, … }` by `computeLayout`
(`packages/desktop/src/window/layout.ts`). The chrome view itself spans the whole
window (`chrome` rect is the full window), and the Home toolbar row is CSS-fixed
from the rail to the window's right edge (`#toolbar { left: var(--rail-width);
right: 0 }`). So the docked chat paints over the trailing 400px of the toolbar:
the address field's tail, 打开, zoom controls, and the Capture toggle.

The chrome renderer already receives the authoritative presentation state:
`broadcastPanels()` sends `panelState` (including `chatDock`) to the chrome,
capture, section, and chat views on every presentation change, and `Shell`
already tracks it (`applyPanelState`). Nothing consumes it for layout today.

## Goals / Non-Goals

**Goals:**

- In the docked presentation the Home toolbar is fully visible and clickable;
  its trailing edge meets the chat column's left edge.
- Toolbar edge tracks dock/undock and close/open transitions on Home.
- Main-process view layout, dock width, capture panel, and omnibox positioning
  remain exactly as specified today.

**Non-Goals:**

- Changing `chatRect`, dock width (400px), dock thresholds, or the slide
  animation of the floating sidecar.
- Restyling the chat column, toolbar, or title band.
- Insetting the title band, navigation rail, or section views — only the Home
  toolbar row ends at the dock edge.

## Decisions

### D1: Fix in the chrome renderer, not in the view layout

The inset is a chrome-internal layout rule: the toolbar is HTML inside the
chrome view, not a separate `WebContentsView`. Applying it in CSS keeps
`computeLayout` as the single owner of view bounds and avoids touching the
docked geometry that other specs and tests pin.

Alternatives rejected:

- Start the docked chat below the toolbar (`chatRect.y = 96` on Home): violates
  the "docked chat starts immediately below the title band" requirement, makes
  the chat top jump 52px when switching between Home and sections, and leaves a
  dead 400px chrome strip above the chat.
- Narrow the chrome view itself by 400px: the title band must span the full
  window width and remain the window drag region.
- Raise the chrome view above the chat view: the chrome view is opaque and
  full-window, so it would cover the chat entirely.

### D2: Drive the inset from the existing `panels.chatDock` broadcast

`Shell` toggles a `chat-docked` body class from the same panel state it already
receives (`onPanels` / `appGetPreferences`), matching the existing
`nav-collapsed` / `section-*` body-class pattern. CSS defines
`--chat-dock-width: 0px` on `body` and `400px` under `body.chat-docked`;
`#toolbar` uses `right: var(--chat-dock-width)`. No new IPC.

The 400px value must match `CHAT_DOCK_WIDTH` in
`packages/desktop/src/window/layout.ts`; the CSS carries a comment pointing at
that constant.

### D3: Leave the omnibox overlay alone

`computeOmniboxOverlayRect` positions the suggestion overlay from the address
field's live `getBoundingClientRect()`, so it follows the inset automatically.
No change to overlay math or the omnibox IPC.

## Risks / Trade-offs

- [CSS constant drifts from `CHAT_DOCK_WIDTH`] → comment on the variable plus a
  manual checklist item; the layout test continues to pin the constant at 400.
- [First frame after startup or fullscreen entry, before `onPanels` reaches the
  chrome renderer, shows the un-inset toolbar] → the chat view is attached in
  the same main-process pass that broadcasts the new state, so the transient is
  a single IPC hop and only on Home; no mitigation beyond the existing startup
  evaluation of the chat presentation.
- [Very narrow window (< 456px) makes the inset larger than the toolbar's
  available width] → the content view is already zero-width in that regime and
  the chat column clamps to the window; flexbox squeezes gracefully, no crash.

## Migration Plan

No data or schema migration. Ships with the next desktop build; behavior applies
immediately on launch and whenever the chat enters or leaves the docked
presentation.

## Open Questions

- None blocking. A future non-400px dock width should surface the width through
  the panel state broadcast instead of duplicating the constant.
