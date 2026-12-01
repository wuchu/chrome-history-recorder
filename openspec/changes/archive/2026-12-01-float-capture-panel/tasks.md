## 1. Layout model

- [x] 1.1 In `packages/desktop/src/window/layout.ts`, stop subtracting `CAPTURE_HEIGHT` from the content rect so `content.height` only depends on `TOOLBAR_HEIGHT`.
- [x] 1.2 Add `computeCaptureOverlay(size, options)` returning `null` when closed and `{ x: 0, y: height - panelHeight, width: contentWidth, height: panelHeight }` when open, with `contentWidth` excluding the Chat width and `panelHeight` clamped to the available content height.
- [x] 1.3 Export constants/helpers needed by the main process and tests without changing the existing `ViewLayout` shape.

## 2. Main-process overlay view

- [x] 2.1 Add a `CAPTURE_PANEL_HTML` path for `renderer/capture.html` next to `RENDERER_HTML`.
- [x] 2.2 Add a lazily created `captureView` (`WebContentsView`, `persist:ui`, existing `preload.js`, `contextIsolation`, no `nodeIntegration`, no `webviewTag`) and harden it like the chrome view (deny popups, block non-`file://` navigation).
- [x] 2.3 Add an attach/detach + raise helper and integrate it into `layout()`: position the overlay from `computeCaptureOverlay`, attach and raise it when open, detach when closed, keep the webContents alive across closes.
- [x] 2.4 Re-raise the overlay at the end of `attachActiveTab()` so it stays above the newly attached content view after tab switches.
- [x] 2.5 Keep the permission/confirm flow correct: `bringChromeToFront()` still raises chrome above the overlay, and the resolve path re-raises the overlay after `attachActiveTab(false)`.
- [x] 2.6 Add the overlay webContents to `isTrusted()` and `broadcastToUi()` so capture/tabs/panels events reach the panel.
- [x] 2.7 Apply the persisted `captureOpen` preference before the first layout so a restored open panel appears immediately.

## 3. Renderer extraction

- [x] 3.1 Create `packages/desktop/renderer/capture.html` with the existing CSP, `styles.css`, a `capture-panel-page` body class, and only the capture section markup.
- [x] 3.2 Create `packages/desktop/renderer/capture-panel.js` with the capture DOM refs, `renderCapture`, candidate list, start/stop, video-mode/gap-fill, scan/save, `onCaptureState`, `onTabs`, and the initial `captureGetState`/`tabsGetState` seeding.
- [x] 3.3 Remove the `#capture` markup from `renderer/index.html` while keeping the toolbar toggle and its `appSetPanelState` wiring.
- [x] 3.4 Remove capture-panel DOM refs, render logic, listeners, and `onCaptureState` subscription from `renderer/app.js`; keep `panelState`/toggle-active handling for the toolbar button.
- [x] 3.5 Remove the old fixed-position/bottom-sidebar panel rules from `renderer/styles.css` and add `body.capture-panel-page` overrides so the panel fills the overlay page; keep shared counter/log/candidate styles.
- [x] 3.6 Confirm the overlay page's CSP allows the shared stylesheet, preload bridge, and local scripts.

## 4. Tests and verification

- [x] 4.1 Update `packages/desktop/test/layout.test.ts`: capture open no longer changes content height.
- [x] 4.2 Add layout tests for overlay bounds with Chat open/closed, closed capture panel (`null`), and tiny windows.
- [x] 4.3 Add or extend a main-process check (e.g. `scripts/check-tabs.cjs` or a new check script) asserting the overlay stays above the active content view after tab activation and below the chrome view while a modal is raised.
- [x] 4.4 Update `packages/desktop/MANUAL-CHECKLIST.md` with floating-panel steps: toggle capture, verify no page reflow, verify Chat composer is not covered, switch tabs, trigger a permission prompt.
- [x] 4.5 Run `pnpm test`, `pnpm lint`, `pnpm format:check`, and the desktop check scripts (`check:renderer`, `check:tabs`).
- [x] 4.6 Run the built app and manually verify the panel floats over a real page, stays anchored on window resize, and restores open on restart.
