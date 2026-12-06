## Why

On macOS with native glass active, the main window is created transparent and the chrome view paints nothing in the content rectangle, so the content area is only ever covered by a child `WebContentsView`. Cold start, page-tab switches, and section switches all briefly expose the desktop through that rectangle: the window is shown before its first paint, sections are created and attached before they render a frame, and every switch removes all content views and re-adds the target, invalidating its compositor surface. The result is a full-transparent flash before content appears, which reads as broken.

## What Changes

- Paint an opaque content backdrop in the chrome view: a theme surface (`--surface-layout`) covering the content rectangle below the title band, aligned with the rail width, section-specific content top, and the docked chat column (which must stay excluded so docked-chat glass remains visible). The backdrop sits under every content view so no uncomposited area can expose the desktop.
- Switch content by visibility instead of re-parenting: previously visited page and section views stay attached and hidden (`setVisible(false)`), and only the target becomes visible. The target is never removed and re-added, so its compositor surface is retained.
- Make content views transparent at the view level (`setBackgroundColor('#00000000')`) so an unpainted page or section shows the chrome backdrop instead of a white or transparent native surface.
- Gate the first window reveal: create the main `BaseWindow` hidden, then show it after the chrome view finishes its first load (with a bounded timeout fallback), so the initial transparent frame is never visible.
- Keep the existing glass behavior unchanged: chrome bands remain translucent over the native material, the docked chat column and floating sidecar keep their own material, and opaque fallbacks (non-macOS, Reduce Transparency, fullscreen, `BMR_DISABLE_GLASS`) still render the backdrop normally.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-browser-shell`: View composition changes from "detach the previous content view and attach the requested view" to "keep only one content view visible; previously visited views may stay attached hidden", and adds a gap-free content presentation requirement covering cold start, tab switches, and first section visits. The "Transparent chrome surface without repaint flashes" requirement is extended so the chrome view may paint an opaque content backdrop (excluding glass regions).
- `desktop-app-runtime`: adds a flash-free window reveal requirement (the main window is not shown until the chrome view has painted, with a timeout fallback).

## Impact

- `packages/desktop/src/main.ts` — window creation (`show: false` + reveal), `attachActiveContent` / `activateTab` / `activateSection` switching, per-view background color, capture/omnibox stacking.
- `packages/ui/src/shell/Shell.tsx` / `packages/ui/src/styles/shell.css` — new backdrop layer aligned via existing body classes and layout variables.
- No IPC contract, persistence, data-profile, extension, or backend changes.
- Manual verification on macOS with glass active and with `BMR_DISABLE_GLASS=1`; no automated coverage target beyond existing compile/type checks.
