## Context

The main `BaseWindow` is created in `packages/desktop/src/main.ts` with a hard-coded 1280×860 size and no position; each launch starts fresh. `BaseWindow` already provides everything needed (`getNormalBounds()`, `isFullScreen()`, `isMaximized()`, `moved`/`resized` events, and `x/y/width/height/fullscreen` constructor options), so this is a main-process persistence feature with no renderer involvement.

The repo already persists per-profile UI state: `browser-session.json` (atomic tmp+rename writes) and `app-preferences.json`. The dev/test/production profile split gives each profile its own `userData` directory, so a profile-scoped file is naturally isolated.

Packaging targets macOS arm64 (`hiddenInset` title bar), but the design stays cross-platform: position, size, fullscreen and maximized are all valid states on Windows/Linux too.

## Goals / Non-Goals

**Goals:**
- Restore the main window's position, size, fullscreen, and maximized state across launches.
- Never strand the window off-screen after a display change.
- Keep the feature main-process only: no new IPC, preload, or renderer surface.
- Crash-tolerant persistence without writing on every pixel of a drag.

**Non-Goals:**
- Persisting the floating Chat sidecar geometry (it is anchored to the main window and auto-positioned).
- Per-workspace window geometry (profiles already isolate state; a workspace switch keeps the app window geometry).
- A settings UI toggle to disable geometry restore.

## Decisions

### D1. Dedicated `window-state.json` instead of extending `AppPreferences`
`AppPreferences` is part of the shared IPC contract (`packages/desktop/src/ipc/contract.ts`) and is exposed to renderers. Window geometry is a main-process concern, and extending `AppPreferences` would couple every unrelated preference write to geometry writes. A dedicated file written with the same atomic tmp+rename pattern as `browser-session.json` keeps the contract untouched.

Rejected: extending `app-preferences.json` (contract churn, write coupling).

### D2. Track the last normal-state bounds; `getNormalBounds()` as primary source
On close, prefer `getNormalBounds()` (works for maximized/fullscreen), backed by a `lastNormalBounds` value recorded from `moved`/`resized` events while the window is neither fullscreen nor maximized. Initializing `lastNormalBounds` from the loaded state (or the default frame) guarantees a usable value even if the user launches into restored fullscreen and quits without ever leaving it.

### D3. Save on close, debounced saves while running
`close` forces a save. `moved`/`resized` schedule a 500 ms debounced save so a crash or forced kill loses at most the last half second of window movement. Both write through the same atomic helper.

### D4. Minimal-intervention validity check
The saved rectangle is accepted unchanged when it intersects some display's work area by at least 200×100 points (allows intentional spanning and partial off-screen placement). Otherwise the window opens at the default 1280×860 centered in the primary display's work area, clamped to fit smaller work areas. Invalid JSON or non-finite/undersized values fall back the same way.

Rejected: always clamping fully into one work area (breaks intentional multi-display spans).

### D5. Restore via constructor options, state flags applied immediately
Bounds are passed as `x/y/width/height` to the `BaseWindow` constructor; `fullscreen: true` is also passed at construction when the last state was fullscreen, and `win.maximize()` is called right after creation when the last state was maximized. The in-memory geometry object is retained for the macOS `activate`-recreation path, so closing and reopening the window without quitting restores the same frame.

Rejected: post-show `setFullScreen(true)` (extra fullscreen animation frame at launch); persisted per-display fullscreen bounds (unnecessary — the restored normal frame already selects the display).

## Risks / Trade-offs

- [macOS `getNormalBounds()` returning fullscreen frame in a corner case] → `lastNormalBounds` from normal-state `resized`/`moved` events (D2) overrides it; it is only consulted when the window has actually been in normal state this session, otherwise the loaded/created frame is kept.
- [`window-state.json` write racing the window close] → synchronous write inside the `close` handler, same pattern as `saveBrowserSessionNow()`; atomic tmp+rename prevents partial files.
- [User intentionally parks the window mostly off-screen] → the 200×100 overlap threshold accepts any reasonably visible frame.
- [Display layout changes between save and restore] → overlap check plus default fallback; no error surfaced (spec: Unreadable or invalid state file).

## Migration Plan

No migration: a missing file yields the default window. Rollback is deleting `window-state.json` and reverting the code; the file is disposable state.

## Open Questions

None.
