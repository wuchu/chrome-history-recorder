## Context

The desktop shell composes a `BaseWindow` from a full-window trusted chrome view (`persist:ui`, preload) plus one attached content `WebContentsView` for the active page or app tab. `computeLayout()` returns a toolbar rect and a content rect; the content rect currently subtracts `TOOLBAR_HEIGHT`, the Chat width, and `CAPTURE_HEIGHT` whenever `captureOpen` is true. The capture panel itself lives inside the chrome renderer as a `position: fixed` bottom section, so raising it above the page is impossible without also raising the whole chrome view, which would capture every mouse event in the window.

The chrome view is already raised above content for the permission/confirm modal (`bringChromeToFront`). That pattern proves view re-ordering works, but it is only acceptable for a blocking modal, not for a persistent panel.

Constraints carried into this change:

- Page/app-tab content must still be a sandboxed `WebContentsView` with no preload; trusted UI stays in trusted views.
- The Chat panel keeps today's docked behavior and must not be covered by the capture panel.
- The existing IPC contract, `captureOpen` preference key, and capture service remain unchanged.
- macOS arm64 is the primary target; no transparency requirement should be introduced if an opaque overlay suffices.

## Goals / Non-Goals

**Goals:**

- Opening/closing the Capture panel leaves the content view bounds unchanged, so pages do not reflow.
- The panel renders above the active page or app tab at the bottom of the content area.
- Panel state, toggles, and persistence behave exactly as today.
- The overlay never intercepts input outside its own rectangle and never sits above a permission/confirm modal.

**Non-Goals:**

- Making the Chat panel floating or changing its width behavior.
- Draggable/resizable/undocked capture panel, rounded floating card, or remembering panel geometry.
- Extracting shared UI components beyond the capture panel.
- Changing capture behavior, counters, or events.

## Decisions

### D1: Dedicated trusted overlay `WebContentsView`

Create a second trusted view (`captureView`) using the `persist:ui` partition and the existing `preload.js`, loading a new `renderer/capture.html`. Attach it as a sibling of `chromeView` and the content views, positioned over the bottom of the content area.

**Why not the alternatives:**

- **Raise `chromeView` + CSS transparency**: the chrome view spans the window; while it is on top it receives every mouse event, so the page becomes unclickable. Fine for a modal, not for a persistent panel.
- **Child `BrowserWindow`**: works but adds window-follow, focus, z-order, and packaging complexity for no user-visible gain over a sibling view.
- **Keep resizing and only add shadow/rounded corners**: does not stop the reflow that motivated the change.

### D2: Panel geometry is derived from the content rect, not the window

`computeLayout()` stops subtracting `CAPTURE_HEIGHT`; content height becomes `window height - TOOLBAR_HEIGHT` regardless of the capture panel.

A new `computeCaptureOverlay(size, options)` returns:

- `null` when `captureOpen` is false.
- Otherwise `{ x: 0, y: height - panelHeight, width: contentWidth, height: panelHeight }` where `contentWidth` excludes the Chat width and `panelHeight = min(CAPTURE_HEIGHT, height - TOOLBAR_HEIGHT)` clamped at zero.

This keeps the panel out of the Chat composer, keeps it glued to the bottom on resize, and handles tiny windows without negative sizes. The overlay view is opaque and exactly panel-sized, so no transparent `WebContentsView` behavior is relied on.

### D3: Explicit z-order lifecycle

Normal order (back to front): chrome → active content view → capture overlay. The modal order is: content → capture overlay → chrome.

- `attachActiveTab()` re-raises the capture overlay after adding the content view, because `addChildView` places the new child on top.
- `bringChromeToFront()` continues to raise the chrome view above everything for permission/confirm modals.
- After the modal resolves, `attachActiveTab(false)` runs and then re-raises the overlay.
- `layout()` positions and attaches/detaches the overlay; a small `raiseChildView()` helper does remove-then-add so re-raising is deterministic.

### D4: Extract capture UI into its own renderer entry

Move the `#capture` markup and the capture-specific logic (DOM refs, `renderCapture`, candidates, start/stop, video mode, gap fill, scan/save, `onCaptureState`, active-tab-kind check) out of `index.html` / `app.js` into:

- `renderer/capture.html` — CSP consistent with `index.html`, links `styles.css`, body class `capture-panel-page`, only the capture section.
- `renderer/capture-panel.js` — same classic-script style, reads `window.desktop`, subscribes to `onCaptureState` and `onTabs`, seeds from `captureGetState` / `tabsGetState`.

Keep the toolbar toggle and `appSetPanelState` wiring in `index.html`/`app.js`. Remove the now-dead body classes and sidebar-bottom rules.

The overlay page reuses `styles.css`; panel-specific overrides live under `body.capture-panel-page` so the fixed positioning from the old in-chrome panel does not apply.

**Why not load `index.html?panel=capture` into the overlay:** it would run the full toolbar/sidebar/copilot renderer a second time, duplicating event subscriptions, modal handlers, and startup work for a 200px strip. A dedicated page is smaller and keeps responsibilities clear.

### D5: Trust and transport wiring

- Add `captureView.webContents` to `isTrusted()` so the panel can call capture/panel IPC.
- Add it to `broadcastToUi()` so `captureState`, `tabs`, and `panels` events reach it (the page ignores unrelated channels).
- Harden it like the chrome view: deny `window.open`, block non-`file://` navigation.
- Keep the existing preload; no new IPC channels.

### D6: Lifecycle and state

- Create the view lazily on first open, then keep it alive detached so reopening preserves the event log and candidate selection.
- Detach on close instead of destroying; `layout()` toggles attachment from `captureOpen`.
- On startup, apply the persisted `captureOpen` preference before the first layout so a restored open panel appears immediately.
- The panel keeps showing "当前标签不是网页" when the active tab is an app tab, driven by the `tabs` broadcast it now subscribes to.

### D7: Tests move from "shrinks content" to "overlay bounds"

- Update `layout.test.ts`: capture open must not change content height; add cases for overlay rect with Chat open/closed, closed panel, and tiny windows.
- Add a main-process policy test (extractable helper) for overlay raise order, or cover it in a check script.
- Keep `check:tabs` coverage for tab switching; add a manual/automated check that the overlay is still visible after switching tabs and after resolving a permission modal.

## Risks / Trade-offs

- **Overlay disappears after tab switch** → `attachActiveTab()` always re-raises it; add a check-script assertion that the overlay is the top child after activation.
- **Overlay covers the permission modal** → chrome is raised last for modals; re-raise the overlay only after resolution.
- **Second renderer process cost** → create lazily; the page is a small classic script, no React/copilot bundle.
- **Panel focus steals shortcuts** → menu accelerators remain application-level; the panel only needs capture controls, and clicking the page returns focus naturally. Wire no page-level shortcuts into the overlay.
- **HTML fullscreen video** → the content view may cover the toolbar in fullscreen but sits below the overlay, so the panel stays visible; acceptable for this change.
- **Page bottom is obscured while the panel is open** → this is the intended trade-off; the page layout stays stable and the panel remains collapsible with the existing toggle.

## Migration Plan

1. Land the layout helper and main-process overlay view behind the existing `captureOpen` state; no data migration.
2. Move renderer markup/logic in the same change so there is no intermediate state with two panels.
3. Rollback is reverting the change: the `captureOpen` preference key and IPC contract are untouched, so old behavior returns without data loss.

## Open Questions

- None blocking. Drag/resizable panel geometry and a floating Chat panel are explicitly deferred to later changes.
