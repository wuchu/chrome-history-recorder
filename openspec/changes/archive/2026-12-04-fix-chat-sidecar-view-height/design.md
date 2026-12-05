## Context

The floating Copilot sidecar is an Electron `BaseWindow` that contains a single
`WebContentsView`. `BaseWindow.contentView` does not lay out its children, so the
view keeps whatever bounds were last assigned. Today those assignments happen only
in three places in `ChatWindowHost`: creation (400×600), docked layout
(`updateDockRect`/`dock`), and `undock()`. Opening or resizing the floating window
changes only the window frame, so a main window taller than 600px leaves the
renderer viewport at 600px and the composer floats above a blank band of window
canvas. CDP measurement confirmed the viewport at 600px while the window was 820px.

## Goals / Non-Goals

**Goals:**

- The floating chat view always matches the sidecar window's content size.
- Composer stays flush with the bottom edge at any main-window height.
- Height tracking stays animation-free and reload-free.
- Docked presentation behavior is untouched.

**Non-Goals:**

- Restyling the composer or changing its paddings.
- Changing sidecar width, anchoring, follow-on-move, or the native addon.
- Supporting user-resizable sidecar windows (the window is non-resizable).

## Decisions

### D1: Sync from the chat window's own `resize` event

Register a `resize` listener on the sidecar `BaseWindow` in `ensureWindow` and
re-assign the view bounds from `win.getContentSize()`.

Rationale: every frame change funnels through the window's native resize
notification, including our instant `setFrame` calls (open reset, `syncGeometry`,
main-window resize), the undock restore, and future paths we add. One listener
covers them all instead of sprinkling `setBounds` calls through `apply`,
`terminateAnimation`, and `syncGeometry`, where it is easy to miss a path again.
The slide animation only changes `x`, not height, so skipping animator
intermediate frames is harmless — the viewport already equals the window height
when a slide starts or ends.

Alternative considered: explicit `syncViewBounds()` calls at each geometry site.
Rejected because it duplicates the geometry flow and still misses anything that
resizes the window outside `ChatWindowHost`.

### D2: Guard the listener against the docked presentation

The view is reparented into the main window while docked. The listener SHALL
return early when `docked` is true (or the view/window is gone) so docked bounds
remain owned by `computeLayout`'s `chatRect`. `undock()` keeps its existing
restore assignment; the subsequent open resize re-syncs if needed.

### D3: Keep window and view width identical

The helper sets both width and height from the content size rather than only
height, so a future window width change cannot leave the view narrower than the
canvas. The window remains fixed at 400px wide.

## Risks / Trade-offs

- [Resize listener fires continuously during interactive main-window resizing] →
  `setBounds` on one view is cheap and the renderer has to reflow its viewport
  anyway; no debounce needed.
- [Native animator intermediate frames may or may not emit Electron `resize`] →
  Only horizontal movement is animated today, so height is already correct when a
  slide starts; the end frame always emits `resize`.
- [Listener leaks if the window is recreated] → the listener is attached to the
  same `BaseWindow` instance that owns the view, so it dies with the window;
  `destroy()` already tears both down.

## Migration Plan

No data or schema migration. Ship with the next desktop build; behavior returns
to the specified window height semantics immediately on launch.

## Open Questions

- None blocking. If a future redesign animates height changes, the viewport should
  be synced to the animation target at slide start rather than only on resize.
