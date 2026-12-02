## 1. Scaffold the `ui` package

- [x] 1.1 Create `packages/ui/package.json` (`name: "ui"`, private, type module) with React 18, React DOM, antd, @ant-design/x, Vite, TypeScript, Vitest, jsdom, and `@types/*`.
- [x] 1.2 Add `packages/ui/tsconfig.json` with strict mode, DOM lib, `jsx: react-jsx`, and `moduleResolution: Bundler`.
- [x] 1.3 Create `packages/ui/vite.config.mts` as a multi-page build with `base: './'`, `root` at the package, HTML inputs under `pages/`, and output to `../desktop/renderer/ui`.
- [x] 1.4 Add `packages/ui/test` setup (vitest + jsdom) and one smoke test so the root `pnpm test` discovers the package.
- [x] 1.5 Add `packages/desktop/package.json` export `"./ipc/contract"` pointing at the contract source for type-only consumption.
- [x] 1.6 Add root scripts: `build:ui` and `dev:ui` (Vite dev server), and insert `ui` before `desktop` in the root `build` order.
- [x] 1.7 Make `packages/desktop` build run the `ui` build first and fail fast when it fails.
- [x] 1.8 Ignore `packages/desktop/renderer/ui/` in `.gitignore`, ESLint, and Prettier ignore lists.

## 2. Build and Electron wiring

- [x] 2.1 Add a `UI_DIR` constant in `packages/desktop/src/main.ts` and repoint the trusted shell, capture, library, start, and error paths at the emitted pages.
- [x] 2.2 Update `packages/desktop/src/browser/app-routes.ts` `localFile` values to the emitted `ui/pages/*.html` paths.
- [x] 2.3 Add a minimal `pages/index.html` entry and verify Electron loads it from `renderer/ui/pages/index.html` with relative assets.
- [x] 2.4 Verify electron-builder still packages the loader output through the existing `renderer/**/*` rule (dry run or packaged build).
- [x] 2.5 Add or update a renderer build check that asserts every expected UI page and its assets exist and use relative references.

## 3. Development hot-reload harness

- [x] 3.1 Add `@vitejs/plugin-react` and configure the dev server: `host: '127.0.0.1'`, `port: 5173`, `strictPort: true`, `base: '/'` in serve and `base: './'` in build.
- [x] 3.2 Add `uiPageUrl(relativePath)` in the desktop main process: dev-server URL only when `!app.isPackaged` and `CAPTURE_UI_DEV_SERVER` is set; otherwise the bundled `file://` path.
- [x] 3.3 Route every page constant (`RENDERER_HTML`, capture, library, start, error) and `sectionUrl` through `uiPageUrl`.
- [x] 3.4 Extend the `will-navigate` allowlist to the dev-server origin when dev mode is active.
- [x] 3.5 Add dev-only CSP entries for the HMR WebSocket (`ws://127.0.0.1:5173`, `ws://localhost:5173`) to trusted pages; keep static non-trusted pages on the strict CSP.
- [x] 3.6 Add `dev:electron` to `packages/desktop` (build main, then start Electron with `CAPTURE_UI_DEV_SERVER`) and root `dev:desktop:ui` (concurrently UI dev server + wait-on + `desktop dev:electron`).
- [x] 3.7 Verify Fast Refresh on a React component and confirm main-process/preload edits require a rebuild and restart.
- [x] 3.8 Verify `pnpm dev:desktop` and `pnpm build` ignore the dev URL and load bundled `file://` assets.
- [x] 3.9 Surface a clear visible error when the dev server is unreachable instead of a blank window.

## 4. Shared bridge and UI infrastructure

- [x] 4.1 Create `packages/ui/src/bridge/types.ts` defining the typed `DesktopApi` (and embedded `chrome.*` surface) using `import type` from the desktop contract.
- [x] 4.2 Implement subscription helpers that register/clean up `on*` listeners and expose React hooks for tabs, sections, panels, find, and modal state.
- [x] 4.3 Declare the `window.desktop` global type once in the package and remove per-page ambient declarations.
- [x] 4.4 Add a desktop-side type test asserting the preload `api` object satisfies the `ui` `DesktopApi` interface.
- [x] 4.5 Create the shared Ant Design dark theme (`ConfigProvider` + token mapping to the existing chrome palette) and global CSS entry.
- [x] 4.6 Extract reusable UI pieces needed by multiple pages (page shell, status text, error banner) into `src/components`.

## 5. Migrate the downloads page (pilot)

- [x] 5.1 Build `pages/downloads.html` + `src/sections/downloads` as React + TypeScript + antd.
- [x] 5.2 Port `downloads.js` behavior: load state, event subscriptions, actions, empty state, and error display.
- [x] 5.3 Preserve the page CSP (local scripts only) and confirm antd styles render.
- [x] 5.4 Point the downloads section path at the new page and verify the running app, including a dev-server/HMR pass.
- [x] 5.5 Add a component/unit test for the downloads view model or main interaction.
- [x] 5.6 Update the relevant Electron check script for the new markup/hooks.

## 6. Migrate the settings page

- [x] 6.1 Build `pages/desktop-settings.html` + `src/sections/settings` as React + TypeScript + antd.
- [x] 6.2 Port all `desktop-settings.js` behavior (session, launch-at-login, backend restart, preferences) without changing outcomes.
- [x] 6.3 Keep the embedded-options relationship unchanged; this page must not depend on `chrome.*`.
- [x] 6.4 Point the settings section path at the new page and verify each control round-trips through IPC.

## 7. Migrate the capture panel

- [x] 7.1 Build `pages/capture.html` + `src/capture` as React + TypeScript + antd.
- [x] 7.2 Port candidate previews, save/discard actions, counters, and overlay behavior from `capture-panel.js`.
- [x] 7.3 Preserve overlay CSP and confirm the panel still loads in the trusted UI partition.
- [x] 7.4 Point `CAPTURE_PANEL_HTML` at the new page and verify capture start/stop flows.

## 8. Migrate the library fallback page

- [x] 8.1 Build `pages/library.html` + `src/sections/library` as React + TypeScript, preserving the current fixed-grid behavior and pagination limit.
- [x] 8.2 Reuse the typed bridge for `listFiles` and backend events; keep the existing thumbnail URLs and empty/error states.
- [x] 8.3 Point `LIBRARY_HTML` at the new page and verify it when the extension Options build is absent.
- [x] 8.4 Leave the masonry/waterfall integration out of scope and note the follow-up in the package README.

## 9. Migrate the trusted shell

- [x] 9.1 Create `src/shell` entry (`pages/index.html`) and a typed store for tabs, sections, panels, find, zoom, permissions, and confirmations using `useSyncExternalStore`.
- [x] 9.2 Port the navigation rail, section header, chat/capture toggles, and collapse persistence from `app.js`.
- [x] 9.3 Port the page-tab strip and address bar (navigate, back/forward, reload, stop, title sync).
- [x] 9.4 Port the find bar, zoom controls, permission modal, and confirmation modal.
- [x] 9.5 Keep existing CSS structure initially; introduce antd only where it does not change layout or behavior.
- [x] 9.6 Verify `check-app-tabs.mjs`, `check-tabs.cjs`, and `check-dock.cjs` (or their replacements) against the React shell.
- [x] 9.7 Remove the old `app.js` and its `styles.css` only after the checks pass.

## 10. Move the Copilot chat into `ui`

- [x] 10.1 Move `renderer/chat` sources into `src/chat` and switch imports to the shared bridge and contract types.
- [x] 10.2 Render the chat from the React shell and remove the standalone `dist/copilot.js` script tag.
- [x] 10.3 Ensure the chat shares React/antd vendor chunks with the shell and remains local-only.
- [x] 10.4 Verify cleanup of subscriptions on reload and that no duplicate send/control listeners remain.
- [x] 10.5 Update `check-renderer-build.mjs` / side-panel checks for the new bundle layout.

## 11. Static pages and cleanup

- [x] 11.1 Move `start.html` and `error.html` into `pages/static/` and point `START_PAGE` / `ERROR_PAGE` at them.
- [x] 11.2 Delete the remaining hand-written files under `packages/desktop/renderer` and `packages/desktop/static` after all paths are migrated.
- [x] 11.3 Update `AGENTS.md`, `ARCHITECTURE.md`, and `README.md` to describe the fifth `ui` package, the dev-server workflow, and the renderer build outputs.
- [x] 11.4 Update `ARCHITECTURE.md` requirement text coverage: UI package ownership, React/TS/antd stack, preload boundary, build outputs, development hot reload.
- [x] 11.5 Run `pnpm lint`, `pnpm test`, `pnpm build`, `pnpm dev:desktop`, and a `dev:desktop:ui` HMR pass; fix regressions.
- [x] 11.6 Confirm packaged-app launch (`pnpm build` + electron) loads every migrated page from the bundle and ignores the dev server.
