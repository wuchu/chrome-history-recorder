## 1. UI Console Foundation

- [x] 1.1 Add `@ant-design/icons`, `@virtuoso.dev/masonry`, and `fflate` to `packages/ui/package.json` and install them.
- [x] 1.2 Create `packages/ui/src/console/runtime.ts`: a typed adapter over `window.desktop.backendRequest` with response unwrapping and the documented shape adaptations (`listFiles` query, `getStats`, queue + scheduler merge, `requeueAllTasks` fan-out, status composition, capture session, backend base URL).
- [x] 1.3 Create `packages/ui/src/console/types.ts` for console config, tag, queue, archive, workspace, Ollama, and media types; do not import from `extension`.
- [x] 1.4 Create a console events hook that subscribes to `api.onBackendEvent` and exposes config/tag/queue/archive/file/trash/backend-state change notifications.
- [x] 1.5 Create a localStorage preference helper that tolerates unavailable or full storage.
- [x] 1.6 Create `useConsoleTheme`: `auto` / `light` / `dark`, one persisted key, `data-theme` on `document.documentElement`, matching Ant Design algorithm, system `prefers-color-scheme` listener, and cross-section change propagation.
- [x] 1.7 Add an ESLint boundary rule preventing `ui` → `extension` and `extension` → `ui` imports.
- [x] 1.8 Add Vitest coverage for the runtime adapter mapping, preference helper, and theme mode resolution.
- [x] 1.9 Create a reusable console page shell that applies the theme and page styles for the four section entries.

## 2. Port Tags, Tasks, and Settings

- [x] 2.1 Port the tag governance surface (system tags, vocabulary refresh, pin, rename, merge, delete) into `packages/ui/src/sections/tags/`.
- [x] 2.2 Port `TaskConsole`, `MediaArchiveCard`, and the task-queue hook into `packages/ui/src/sections/tasks/`, replacing chrome messaging with the console runtime.
- [x] 2.3 Subscribe the tasks surface to queue and scheduler backend events so counts update without reload.
- [x] 2.4 Port the settings surfaces — video capture, Ollama, appearance, workspace, advanced diagnostics, media index maintenance, and desktop controls — into `packages/ui/src/sections/settings/`.
- [x] 2.5 Port prompt-template drafts, save, and reset flows into the tasks section.
- [x] 2.6 Add `pages/tags.html` and `pages/tasks.html`, their `main.tsx` entries, and Vite multi-page inputs.
- [x] 2.7 Update `pages/library.html` and `pages/desktop-settings.html` to point at the ported entries and remove the "Options bundle unavailable" fallback copy.
- [x] 2.8 Add the backend origin (and `media:` if used) to the new pages' `img-src` / `media-src` CSP.
- [x] 2.9 Manually verify tags (pin/rename/merge/delete), tasks (start/pause/retry/clear/rescan, archive toggle/run), settings saves, theme switching, and desktop controls against a running backend.

## 3. Port the Media Library

- [x] 3.1 Port `MasonryItem`, `VirtualMasonryGrid`, and `MediaDetail` with their CSS modules into `packages/ui/src/console/media/`.
- [x] 3.2 Port `utils/media`, `useColumnCount`, `useCombinedMedia`, and `useHistoricalImages`; replace `react-i18next` usage with the existing Chinese literal text.
- [x] 3.3 Port the media library view: search parsing/suggestions, filters, sorting, selection, trash view, and empty/loading states.
- [x] 3.4 Replace chrome messaging with the console runtime and subscribe to file/trash backend events for debounced reloads.
- [x] 3.5 Port media export (zip via `fflate`) and downloads through the desktop download bridge instead of `chrome.downloads`.
- [x] 3.6 Resolve media file and thumbnail URLs from `api.backendGetInfo().httpBaseUrl` (or `media://vfs`) and align page CSP.
- [x] 3.7 Add unit tests for media normalization, search parsing, and the export/mutation view models.
- [x] 3.8 Manually verify the built library: thumbnails, video playback, search, tag filter, trash/restore/purge, download/export, and AI requeue.

## 4. Desktop Host Integration

- [x] 4.1 Extend `SectionId` to `home | library | downloads | tags | tasks | settings` and add `tags` / `tasks` section definitions.
- [x] 4.2 Set `library` and `settings` definitions to `preload: 'main'`, remove their `optionsHash`, and keep `downloads` unchanged.
- [x] 4.3 Update the rail labels, icons, order (首页 · 媒体库 · 下载 · 标签 · 任务 · 设置), titles, and keyboard shortcuts to cover six destinations.
- [x] 4.4 Switch section URL resolution and view creation to always load `ui` pages with the main preload.
- [x] 4.5 Update desktop route tests for six sections and remove or rewrite tests that assert the Options console routing.
- [x] 4.6 Verify `pnpm build:ui` output contains the six section pages and that the desktop host loads each one.

## 5. Remove the Legacy Options Host Path

- [x] 5.1 Delete `packages/desktop/src/options/preload.ts`, `options/protocol.ts`, and `options/message-router.ts`, plus their tests.
- [x] 5.2 Remove `registerOptionsProtocol`, the `options` scheme registration, `EXTENSION_OPTIONS_HTML`, `sectionUsesOptions()`, and any `options://` navigation allowances.
- [x] 5.3 Remove the Options-specific preload selection so every section uses `preload.js` with `contextIsolation: true`.
- [x] 5.4 Update `dev:desktop` and `dev:desktop:debug` so they no longer build the extension for UI; audit `build` ordering and keep the extension build only as a product deliverable.
- [x] 5.5 Update `check-renderer-build.mjs` and `check-app-tabs.mjs` for the new page inventory and section list.
- [x] 5.6 Update `ARCHITECTURE.md`, `README.md`, and `AGENTS.md` to state that `ui` owns the desktop console, desktop does not consume the extension Options build, and the two packages do not import each other.

## 6. Final Verification

- [x] 6.1 Run `pnpm lint`.
- [x] 6.2 Run `pnpm test` and `pnpm test:coverage`.
- [x] 6.3 Run `pnpm build:ui` and the desktop renderer checks.
- [x] 6.4 Run a full `pnpm build` to confirm package ordering and the extension build still succeed.
- [x] 6.5 Run a desktop smoke test covering section switching, library actions, tags, tasks, settings saves, theme modes, backend restart, and a packaged-style launch without the extension build present.
