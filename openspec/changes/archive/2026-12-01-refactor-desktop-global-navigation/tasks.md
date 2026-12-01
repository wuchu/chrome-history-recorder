## 1. Layout & window geometry

- [x] 1.1 Add `NAV_WIDTH_COLLAPSED`, `NAV_WIDTH_EXPANDED`, `HOME_TOP`, `SECTION_TOP` constants and a `SectionId` type in `packages/desktop/src/window/layout.ts`
- [x] 1.2 Extend `computeLayout` to accept `{ section, navCollapsed, chatOpen }` and return content bounds inset by the rail, the section-appropriate top bar, and the chat column
- [x] 1.3 Update `computeCaptureOverlay` to inset `x` and width by the rail and to return `null` outside Home
- [x] 1.4 Update `packages/desktop/test/layout.test.ts` for the section × rail × chat × capture matrix

## 2. Section model in the main process

- [x] 2.1 Introduce `activeSection` state, a `Map<SectionId, SectionViewRuntime>`, and `sectionState()` in `packages/desktop/src/main.ts`
- [x] 2.2 Replace `openAppTab`/`APP_TAB_DEFINITIONS` with `activateSection(section)` and lazy `ensureSectionView(section)` using the existing trusted partition/preload logic
- [x] 2.3 Make `BrowserTabModel` and `tabState()` page-only: remove `kind: 'app'`, `appRoute` handling, and app-tab branches in `app.js`/`tabState`
- [x] 2.4 Rework `attachActiveTab`/`layout` to attach the active page view in Home or the active section view elsewhere, detaching without destroying
- [x] 2.5 Route trusted IPC/broadcasts to section views; keep page views excluded; update `isTrusted` allow-listing
- [x] 2.6 Scope capture overlay to Home and map `openLibrary` to `activateSection('library')`
- [x] 2.7 Remove the `☰` app-page popup menu handler and `IPC.appShowMenu` usage

## 3. IPC contract & preload bridges

- [x] 3.1 Add `sectionGetState`, `sectionActivate`, `navSetCollapsed` and an `EVENTS.section` broadcast to `src/ipc/contract.ts` with types
- [x] 3.2 Expose the new section/nav methods and `onSection` in `src/preload.ts`
- [x] 3.3 Extend `src/options-preload.ts` with a `window.__desktopControls__` bridge (session info/profile, clear site data, launch-at-login, backend state/restart) and set `window.__DESKTOP_EMBED__ = true`
- [x] 3.4 Add TypeScript types for the embed flag and desktop controls bridge; update `test/ipc-contract.test.ts`

## 4. Renderer shell (rail, top bar, chat)

- [x] 4.1 Add the left navigation rail DOM (`首页/媒体库/下载/设置`) and active-destination styling in `renderer/index.html`
- [x] 4.2 Wire `app.js` to `sectionGetState`/`sectionActivate`/`navSetCollapsed` and toggle a body section class
- [x] 4.3 Hide the toolbar, tab strip, address bar, and capture panel when a non-Home destination is active
- [x] 4.4 Move the Chat toggle into a fixed top-right control and make the chat column global (all destinations)
- [x] 4.5 Add rail/section layout, collapse states, and section-header styles in `renderer/styles.css`
- [x] 4.6 Remove legacy hidden sidebar sections (`#agent`, `#session`, `#backend`, `#downloads`) and the `☰` button markup

## 5. Options app embed mode & merged settings

- [x] 5.1 Add an embed mode to `packages/extension/src/entrypoints/options/App.tsx` that hides the AntD sider/menu when `window.__DESKTOP_EMBED__` is set
- [x] 5.2 Render the Library route full-bleed as `MediaLibrary` (masonry `VirtualMasonryGrid`) in embed mode
- [x] 5.3 Add a desktop-only settings card (session/profile, clear login, launch-at-login, backend restart) using `window.__desktopControls__`
- [x] 5.4 Remove the "open 媒体库 / AI 设置 / 下载" buttons and demote `renderer/desktop-settings.html` / `desktop-settings.js` to a bundle-missing fallback
- [x] 5.5 Ensure the extension (non-desktop) build is unchanged when the embed globals are absent

## 6. Section surfaces wiring

- [x] 6.1 Point the Library section at `options://local/options.html#library` in embed mode, with `library.html` as fallback when the bundle is missing
- [x] 6.2 Point the Settings section at `options://local/options.html#settings` in embed mode
- [x] 6.3 Keep the Downloads section on `downloads.html` with its existing IPC
- [x] 6.4 Update `src/browser/app-routes.ts` (or replace it) to define section route/definition metadata

## 7. Persistence

- [x] 7.1 Add `activeSection` and `navCollapsed` to `app-preferences.json` load/save with validation and Home/collapsed fallbacks
- [x] 7.2 Restore the active destination and rail state on launch; keep `browser-session.json` restoring page tabs into Home
- [x] 7.3 Initialize section views for a restored non-Home destination on launch

## 8. Tests

- [x] 8.1 Add section singleton/lifecycle and trusted-sender tests (`test/section-*` or extend `test/app-routes.test.ts`)
- [x] 8.2 Update `test/tab-model.test.ts` for page-only tabs and `test/options-router.test.ts`/`ipc-contract` for the new channels
- [x] 8.3 Add renderer checks for rail switching, global chat toggle, and Home-only browser chrome

## 9. Documentation

- [x] 9.1 Update `packages/desktop/README.md` navigation/surface sections
- [x] 9.2 Update `ARCHITECTURE.md` and the desktop manual checklist for the rail/section model

## 10. Verification

- [x] 10.1 Run `pnpm test` and fix failures
- [x] 10.2 Run `pnpm lint` and `pnpm build`
- [x] 10.3 Manually verify: rail switching, Home tab preservation, masonry library, merged settings, downloads, global chat, capture panel Home-only, restart restore
