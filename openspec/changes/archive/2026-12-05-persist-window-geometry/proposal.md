## Why

The main window is always created at the hard-coded 1280×860 size with no position, so every launch discards the size, position, and fullscreen/maximized state the user left behind. Browsers restore window geometry on relaunch; users expect the workspace to come back exactly where they left it.

## What Changes

- Persist the main window's normal bounds (x, y, width, height), maximized state, and fullscreen state when the window closes, in a dedicated `window-state.json` under the profile-scoped `userData` directory (atomic tmp+rename write, same pattern as `browser-session.json`).
- Restore the saved geometry on the next launch: create the window at the saved bounds, re-enter fullscreen or maximize when that was the last state, and fall back to the 1280×860 default when no valid state exists.
- Guard against stale geometry: clamp the saved rect into the matching display's work area and fall back to the default centered window when the saved rect no longer overlaps any display (display removed or resolution changed).
- Track the last normal-state bounds through `moved`/`resized` so fullscreen/maximized closes still persist a usable frame; debounce runtime saves and force one save on close.
- No renderer, preload, or IPC contract changes; the state file is main-process only.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `desktop-app-runtime`: adds a "Window geometry persistence" requirement covering restore on launch, fullscreen/maximized restore, and off-screen fallback.

## Impact

- `packages/desktop/src/main.ts` — restore during `createWindow()`, save wiring on `close` / `moved` / `resized`.
- `packages/desktop/src/window/window-state.ts` (new) — state load/save plus bounds validation/clamping helpers.
- `packages/desktop/test/window-state.test.ts` (new) — unit tests for validation, clamping, and fallback.
- `packages/desktop/MANUAL-CHECKLIST.md` — manual verification items.
- No changes to `AppPreferences`, the preload bridge, or any renderer code; the dev/test/production profile split already isolates the file.
