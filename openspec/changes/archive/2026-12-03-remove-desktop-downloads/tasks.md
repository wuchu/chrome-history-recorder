## 1. Remove the UI downloads section

- [x] 1.1 Delete `packages/ui/src/sections/downloads/` (`DownloadsPage.tsx`, `view-model.ts`, `main.tsx`)
- [x] 1.2 Delete `packages/ui/pages/downloads.html`
- [x] 1.3 Delete `packages/ui/test/downloads.test.ts`
- [x] 1.4 Delete `packages/ui/src/styles/pages.css` (its only importer is the downloads entry)
- [x] 1.5 Remove the `downloads` input from `packages/ui/vite.config.mts`
- [x] 1.6 In `packages/ui/src/shell/Shell.tsx`, remove the 下载 entry from `SECTION_TITLES`, `NAV_ITEMS`, the `section-downloads` body-class list, and the `DownloadOutlined` import; change the section shortcut array to `['home', 'library', 'tags', 'tasks', 'settings']`
- [x] 1.7 In `packages/ui/src/bridge/types.ts`, remove `DownloadsState` imports/re-exports and the `downloadsGetState` / `downloadCancel` / `downloadOpen` / `downloadShow` / `downloadClear` / `onDownloads` declarations; keep `download`

## 2. Remove desktop host wiring

- [x] 2.1 In `packages/desktop/src/window/layout.ts`, remove `'downloads'` from `SectionId`
- [x] 2.2 In `packages/desktop/src/browser/app-routes.ts`, remove the `downloads` section definition
- [x] 2.3 In `packages/desktop/src/ipc/contract.ts`, remove `IPC.downloadsGetState` / `downloadCancel` / `downloadOpen` / `downloadShow` / `downloadClear`, `EVENTS.downloads`, `DownloadStatus`, `DownloadItemState`, `DownloadsState`, and `DownloadActionResult`; keep `IPC.download`
- [x] 2.4 In `packages/desktop/src/preload.ts`, remove the five download-manager methods and `onDownloads`; keep `download`
- [x] 2.5 In `packages/desktop/src/main.ts`, remove the download-manager block: `downloadStates`, `downloadItems`, `downloadSessions`, `downloadCounter`, `downloadsState`, `broadcastDownloads`, `sanitizeDownloadFilename`, `uniqueDownloadPath`, `updateDownload`, `beginDownload`, `installDownloadHandler`, and `downloadById`
- [x] 2.6 Remove the five download-manager IPC handlers (`downloadsGetState` / `downloadCancel` / `downloadOpen` / `downloadShow` / `downloadClear`); keep the `IPC.download` handler and its `media://` copy path
- [x] 2.7 Remove both `installDownloadHandler(...)` calls while keeping the adjacent `installPermissionHandler(...)` calls; drop now-unused imports (`DownloadItem`, `DownloadItemState`, `DownloadsState`, and the `shell` electron import)
- [x] 2.8 Confirm no `will-download` listener or `setDownloadPath` call remains

## 3. Update scripts and tests

- [x] 3.1 In `packages/desktop/scripts/check-renderer-build.mjs`, remove `downloads.html` from `expectedPages`
- [x] 3.2 In `packages/desktop/scripts/check-app-tabs.mjs`, remove the downloads activation, `downloadsOk` assertion, downloads target check, and the `downloads` regex entry
- [x] 3.3 In `packages/desktop/scripts/check-console-acceptance.mjs`, remove `downloads` from the section-page URL regex
- [x] 3.4 In `packages/desktop/test/app-routes.test.ts`, update `SECTION_IDS` / `NAV_SECTION_IDS` expectations and remove the `SECTION_DEFINITIONS.downloads` assertion

## 4. Update specs and documentation

- [x] 4.1 Update the `Purpose` paragraphs in `openspec/specs/desktop-global-navigation/spec.md` and `openspec/specs/desktop-app-tabs/spec.md` to drop 下载
- [x] 4.2 Update `README.md` lines describing the rail and browser parity features
- [x] 4.3 Update `ARCHITECTURE.md` desktop diagrams and rail descriptions
- [x] 4.4 Update `packages/desktop/README.md` to remove the downloads list, `will-download`, and the rail/section mentions

## 5. Verification

- [x] 5.1 Run `pnpm test` and fix failures from removed types/exports
- [x] 5.2 Run `pnpm lint` and `pnpm format:check`
- [x] 5.3 Run `pnpm build:ui` and the renderer build check; confirm `downloads.html` is no longer expected
- [x] 5.4 Verify the rail shows 首页 / 媒体库 / 标签 / 任务 / 设置, and the section views render (`check-app-tabs.mjs` passes with no downloads target); the `⌘/Ctrl+1..5` mapping is verified in source
- [x] 5.5 Verify a page download (link with `download` attribute) opens the platform save dialog; cancelling leaves no file
- [x] 5.6 Verify media-library single download saves a 257 KB image (262,696 bytes) and a 50-item zip export saves an 11.8 MB `media-export-*.zip` through the platform save dialog
- [x] 5.7 Run `openspec validate remove-desktop-downloads --strict`
