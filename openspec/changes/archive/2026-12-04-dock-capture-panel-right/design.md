## Context

The desktop shell is an Electron `BaseWindow` composed from `WebContentsView`s: a full-window `chromeView` renders the title band, toolbar, rail, and Chat column; page and section views are laid out into the remaining content rectangle. The Capture panel is a separate trusted `WebContentsView` loading `capture.html`, not markup inside the chrome renderer.

Today `packages/desktop/src/window/layout.ts` computes a bottom overlay for it: `CAPTURE_HEIGHT = 200`, anchored at `y = windowHeight - 200`, spanning the Home content width, and `computeLayout` ignores `captureOpen`, so the page does not resize. The current `desktop-browser-shell` requirement explicitly mandates this "overlay without resizing" behavior.

The owner has chosen a right-side dock instead: 320px wide, full content height, immediately left of the Chat column, with the page narrowing by the same amount.

## Goals / Non-Goals

**Goals:**

- Dock the Home Capture panel to the right of the page content at a fixed 320px width.
- Resize the Home content view so the page is never covered by the panel.
- Keep the panel adjacent to the Chat column when Chat is open, and at the window's right edge when Chat is closed.
- Preserve existing behavior: Home-only visibility, toggle in the Home toolbar, persisted open/closed state, layering above the page view and below permission/confirm modals.
- Keep the capture panel a separate trusted view; no IPC, preload, or capture-pipeline changes.

**Non-Goals:**

- User-resizable panel width or width persistence.
- Moving the Capture panel into the chrome renderer or merging it with the Chat column.
- Changing the extension side panel or the capture session model.
- Adding a minimum page width or auto-collapsing Chat at narrow window sizes.

## Decisions

### 1. Reposition the existing view rather than re-parenting it

Keep the standalone `capture.html` `WebContentsView` and only change its bounds. The chrome renderer, preload allow-list, and capture IPC bridge stay untouched.

*Alternative rejected:* render the panel inside the chrome React tree. That would mix a capture surface into the shell renderer, require new IPC plumbing for the existing `CapturePanel` component, and diverge from the section-view model.

### 2. `computeLayout` owns the content shrink

Add the dock width to the layout calculation:

```
available = windowWidth - navWidth - (chatOpen ? CHAT_WIDTH : 0)
captureWidth = section === 'home' && captureOpen
  ? min(CAPTURE_WIDTH, available)
  : 0
content.width = available - captureWidth
```

This keeps a single source of truth. `computeCapturePanel` then derives its rectangle from the same inputs instead of independently deciding how wide the page should be.

### 3. Right-anchor the panel to the content edge

```
x = navWidth + content.width
y = TOOLBAR_HEIGHT
width = captureWidth
height = max(0, windowHeight - TOOLBAR_HEIGHT)
```

This places the panel's right edge at the Chat column's left edge (`windowWidth - CHAT_WIDTH`) when Chat is open, and at the window's right edge when Chat is closed. The panel starts below the Home toolbar, aligned with the top of the page content.

Clamp order matters for degenerate windows: compute `available` first, then `captureWidth = min(320, available)`, then `content.width = available - captureWidth`. A tiny window can still produce a zero-width page, matching the existing behavior when Chat alone squeezes content to zero.

### 4. Rename layout symbols to match the new role

- `CAPTURE_HEIGHT = 200` → `CAPTURE_WIDTH = 320`
- `computeCaptureOverlay` → `computeCapturePanel`
- `layoutCaptureOverlay` → `layoutCapturePanel`, `raiseCaptureOverlay` → `raiseCapturePanel` in `main.ts`

The rename is small (two call sites plus tests) and prevents future readers from assuming overlay semantics. Behavior of the view's stacking is unchanged.

### 5. Restyle the panel page as a vertical column

In `packages/ui/src/styles/shell.css`, the `body.capture-panel-page` rules change from a horizontal bottom strip to a vertical dock:

- `border-top` → `border-left`, and the inset highlight moves to the left edge.
- `#capture` remains a full-height scroll container; the activity log gets the remaining vertical space instead of the current 70px cap.
- Control rows remain stacked; the existing flex button rows work at 320px.

A full height of `windowHeight - 96` gives ample room, so the log can grow rather than scroll inside a 70px box.

## Risks / Trade-offs

- **Page reflows when the panel toggles** → This is inherent to docking and is the same behavior as toggling Chat. The owner explicitly chose the dock over the non-resizing overlay.
- **Narrow pages when both panels are open** → At 1280px the page is 544px; at 1024px it is 288px. The panel width clamps to available space and the user can close Chat. A minimum page width is deliberately out of scope.
- **Capture page designed for a wide strip** → Verify at 320px that buttons, the video-mode select, counters, and candidate checkboxes wrap cleanly; adjust only CSS.
- **Spec/test wording drift** → Several places say "bottom" or "overlay". Update the three delta specs and rewrite the layout tests in the same change.
- **Resizing a page while capture is active** → The page view is already resized by the Chat toggle, so the capture pipeline must not assume a fixed viewport. No change expected, but the manual verification list should include an active-capture toggle.

## Migration Plan

- No data migration. `captureOpen` is already persisted and keeps its meaning.
- Deploy as a normal code change. Rollback is a revert; the persisted boolean is compatible either way.

## Open Questions

- None. Fixed 320px width, no drag-to-resize, no Chat auto-collapse.
