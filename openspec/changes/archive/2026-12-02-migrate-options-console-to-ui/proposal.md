## Why

The desktop app currently renders its 媒体库 and 设置 sections by loading the Chrome extension's built Options bundle through a custom `options://` protocol, a `chrome.*` shim in `options-preload.ts`, and a message router that translates extension messages into backend RPC. The `ui` package only contains fallback stubs. This couples the desktop UI to an extension build artifact, keeps a permanent host-difference adapter as indirection, and makes the desktop dev loop depend on building the extension. Desktop should own its console UI directly.

## What Changes

- Port the Options console surfaces — media library, tag governance, tasks/archive, and settings — into `packages/ui` as desktop-owned section pages. The Overview tab is not migrated as a separate page because 首页 is already the browser.
- Add 标签 and 任务 destinations to the global navigation rail, alongside 首页, 媒体库, 下载, and 设置.
- Replace `chrome.runtime` messaging, `chrome.storage.local`, and `chrome.downloads` usage with the typed `window.desktop` bridge: `backendRequest`, `onBackendEvent`, `captureGetState`, and `download`.
- Preserve the console's 自动 / 亮色 / 暗色 theme modes, persisted in `localStorage`; the Home shell remains dark in this change.
- **BREAKING** Remove the desktop's `options://` protocol, `options-preload.ts`, `options/message-router.ts`, `EXTENSION_OPTIONS_HTML` loading, `sectionUsesOptions()`, and the "Options bundle unavailable" fallback path.
- **BREAKING** Desktop section pages no longer load the extension's built Options bundle; the embedded `chrome.*` shim is removed. Desktop and extension no longer share Options UI code — each keeps its own implementation.
- The extension's own Options page is unchanged and remains a separate implementation. No `ui` ↔ `extension` imports are introduced in either direction.
- Remove the desktop dev/build dependency on the extension UI build: `pnpm dev:desktop` no longer builds the extension before launching.
- Replace the placeholder `LibraryPage` and `SettingsPage` implementations in `packages/ui` with the ported console pages.

## Capabilities

### New Capabilities

- `desktop-options-console`: Desktop-owned console sections (media library, tags, tasks, settings), typed desktop-bridge data access, live backend event updates, three-mode theme persistence, and the boundary that desktop UI never imports extension code.

### Modified Capabilities

- `desktop-global-navigation`: The rail gains 标签 and 任务 destinations and presents six stable destinations.
- `desktop-app-tabs`: 标签 and 任务 become trusted sections; 媒体库 and 设置 render UI-owned pages rather than an embedded extension console, and the extension-bundle fallback requirement is removed.
- `desktop-ui-package`: The `ui` package owns all console section sources and consumes only the main desktop preload; the embedded `chrome.*` shim and extension Options build dependency are removed.
- `architecture-consistency`: Architecture documentation SHALL describe the desktop-owned console and SHALL no longer describe the extension Options bundle as the desktop settings implementation.

## Impact

- `packages/ui`: new console section sources, ported media-library components/hooks, CSS modules, Vite page entries, and new dependencies (`@ant-design/icons`, `@virtuoso.dev/masonry`, `fflate`); removal of the placeholder library/settings implementations and their fallback messaging.
- `packages/desktop`: `SectionId` and section definitions gain `tags` and `tasks`; `main.ts` drops options protocol/preload selection; `options/preload.ts`, `options/protocol.ts`, `options/message-router.ts`, and related tests are removed; all section views use the main preload.
- Root scripts: `dev:desktop` no longer runs the extension build.
- Docs: `ARCHITECTURE.md` and repository package guidance updated for the new ownership boundary.
- Tests: desktop route/options-router tests are removed or rewritten; ui tests cover the bridge adapter and ported view models; the renderer build check expects the new pages.
- The Chrome extension packages remain functionally unchanged; the desktop app no longer consumes their build output for UI.
