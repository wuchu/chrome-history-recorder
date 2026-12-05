## Why

macOS 26 ships Liquid Glass as the native material language, but the desktop shell still paints opaque flat panels, so the app looks foreign next to native windows. CSS cannot reproduce the effect because Chromium cannot sample the desktop behind a transparent window. The app already ships a hardened AppKit N-API addon, so the real material can be adopted without a new third-party dependency.

## What Changes

- Make the macOS main window and the floating chat window transparent, and expose transparent canvases in the chrome and chat renderers so native material can show through the title band, navigation rail, and Copilot panel.
- Phase 1: apply Electron's built-in `vibrancy: 'under-window'` material as the first backend, and introduce a shared `glass` availability flag plus glass-tinted surface tokens with opaque fallbacks. This validates the transparency pipeline, theme adaptation, and readability before any private API is involved.
- Phase 2: extend the existing `window_order` N-API addon with region-level `NSGlassEffectView` support for the title band, navigation rail, docked chat column, and floating chat window, including per-region corner radius and tint.
- Keep dual-theme support: the app theme (system / forced light / forced dark) drives the native appearance and the CSS glass tints together.
- Fall back to the current opaque surfaces on non-macOS, on macOS without `NSGlassEffectView` (classic `NSVisualEffectView` blur), when Reduce Transparency is enabled, and in fullscreen where the desktop backdrop is unavailable.
- Keep content readable: glass stays in the chrome layer; chat messages, approvals, and composer keep a high-opacity content material. Tab-strip and toolbar surface distinctions remain visible over glass.
- Add layout synchronization, runtime fallback diagnostics, automated token/state tests, and a manual macOS verification checklist.

## Capabilities

### New Capabilities

- `desktop-liquid-glass`: native macOS glass material for the desktop title band, navigation rail, docked chat column, and floating chat window, with dual-theme adaptation, geometry synchronization, readability constraints, and explicit fallbacks.

### Modified Capabilities

- `desktop-window-chrome`: the title band, Home toolbar row, and page tabs keep their surface distinctions while rendered as translucent tints over native glass instead of opaque panels.
- `desktop-global-navigation`: the navigation rail renders on the native glass backdrop when available and keeps its interaction and layout behavior unchanged.
- `desktop-copilot-react-island`: the chat renderer hosts its canvas on the native glass backdrop when available, while message and composer content surfaces stay readable.
- `desktop-ui-package`: the shared theme gains glass surface tokens and a glass-availability state consumed by every trusted renderer, with opaque equivalents in both themes.

## Impact

- `packages/desktop/src/main.ts`: transparent window setup, glass availability/state, theme tint updates, layout-driven region sync.
- `packages/desktop/src/chat-host/chat-window.ts`: transparent floating chat window, docked/floating region wiring.
- `packages/desktop/src/window/` and `packages/desktop/native/window-order/`: new glass backend wrapper and native region APIs.
- `packages/desktop/src/ipc/contract.ts` and `packages/desktop/src/preload.ts`: glass state exposure to the chrome and chat renderers.
- `packages/ui/src/styles/`, `packages/ui/src/theme/`, `packages/ui/src/shell/`, `packages/ui/src/chat/`: glass tokens, transparent canvases, translucent chrome/chat surfaces, and fallback classes.
- Tests: theme token consistency, window chrome/glass state, layout region geometry, and manual macOS visual checks.
- No packaging change: the existing `native/**` build, `asarUnpack`, and `disable-library-validation` entitlement already cover a macOS native addon.
