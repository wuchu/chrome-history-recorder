## 1. Window state module

- [x] 1.1 Create `packages/desktop/src/window/window-state.ts`: `WindowState` type (`bounds`, `maximized`, `fullscreen`), `loadWindowState(path)` returning `null` on missing/invalid content, `saveWindowState(path, state)` with atomic tmp+rename write, and `resolveWindowBounds(state, displays, defaultSize)` implementing the 200×100 overlap check, default-centered fallback, and work-area clamp.
- [x] 1.2 Create `packages/desktop/test/window-state.test.ts`: valid restore, off-screen fallback to centered default, undersized/invalid values, corrupted JSON, atomic write overwrite, and clamp-when-work-area-smaller cases.

## 2. Main-process wiring

- [x] 2.1 In `packages/desktop/src/main.ts`, load the saved state at startup (before `createWindow()`), resolve the bounds against `screen` displays, pass `x/y/width/height` and `fullscreen` to the `BaseWindow` constructor, and call `win.maximize()` right after creation when the saved state was maximized.
- [x] 2.2 Track `lastNormalBounds` from `resized`/`moved` while the window is not fullscreen or maximized; in the existing `close` handler save `{ bounds, maximized, fullscreen }` synchronously, and add a 500 ms debounced save for runtime moves/resizes.
- [x] 2.3 Keep the in-memory geometry for the `activate` recreation path so closing and reopening the window restores the same frame.

## 3. Docs and verification

- [x] 3.1 Update `packages/desktop/MANUAL-CHECKLIST.md`: move/resize → quit → relaunch restores the frame; fullscreen quit relaunches fullscreen with the normal frame intact; maximized restores maximized; edited off-screen coordinates fall back to the centered default.
- [x] 3.2 Run `pnpm test`, `pnpm lint`, `pnpm --filter desktop exec tsc -p tsconfig.json`, and `pnpm build:ui`; format touched files with Prettier.
- [x] 3.3 Runtime check in an isolated development profile (temporary `BMR_HOME` and Electron user-data dir): resize/position the window, quit, relaunch and compare bounds via the main-process inspector; repeat for fullscreen and maximized; inject an off-screen rect into `window-state.json` and confirm the default fallback; then tear the instance down.
