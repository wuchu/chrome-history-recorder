## Why

Opening the bottom Capture panel currently subtracts `CAPTURE_HEIGHT` from the page viewport, so every page reflows upward whenever the user wants to check capture status. On video, social, and fixed-layout pages this moves content mid-observation and makes the panel feel like it is pushing the browser apart rather than floating over it.

## What Changes

- Render the Capture panel in a dedicated trusted overlay view stacked above the active page/app tab instead of inside the full-window chrome view.
- Stop subtracting the capture panel height from the page content bounds; the content view keeps `window height - toolbar height` when capture opens.
- Keep the Chat panel behavior unchanged: it still docks on the right and contracts the content width.
- Position the overlay at the bottom of the content area, spanning the content width (not covering the Chat composer), with the existing fixed 200px height.
- Move the capture panel markup and logic out of the main chrome renderer into a dedicated `renderer/capture.html` + `capture-panel.js` entry that reuses the existing trusted preload and IPC contract.
- Keep panel visibility in the same global top-right toggle group and keep the persisted `captureOpen` preference semantics.
- Ensure the overlay stays above the active content view after tab switches and returns below the chrome view when a permission/confirm modal is raised.
- **BREAKING (spec behavior)**: `desktop-browser-shell` changes from "the layout resizes the content view for the bottom panel" to "the bottom panel overlays content without resizing it".

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-browser-shell`: The "Collapsible side and bottom panels" requirement and the "View composition → Resize the window" scenario change so that the Capture panel is an overlay rather than a content-resizing dock.

## Impact

- **Main process**: `packages/desktop/src/window/layout.ts` (new overlay rect helper, stop subtracting capture height), `packages/desktop/src/main.ts` (create/position/raise the overlay view, include it in `isTrusted`/`broadcastToUi`, harden it like the chrome view).
- **Renderer**: remove `#capture` markup and capture-panel logic from `renderer/index.html`, `renderer/styles.css`, and `renderer/app.js`; add `renderer/capture.html` and `renderer/capture-panel.js`.
- **Tests**: update `packages/desktop/test/layout.test.ts`; add coverage for overlay bounds, visibility, and z-order policy.
- **Docs**: update `packages/desktop/MANUAL-CHECKLIST.md` with floating-panel verification steps.
- **No API or dependency changes**: the preload, IPC channels, and capture service contract stay the same.
