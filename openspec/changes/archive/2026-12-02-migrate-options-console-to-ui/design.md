## Context

The desktop host loads its 媒体库 and 设置 sections from the Chrome extension's built Options bundle:

```
WebContentsView
  → options://local/options.html#library|#settings
  → extension/.wxt/chrome-mv3/options.html
  → App.tsx → chrome.runtime.sendMessage(...)
  → options-preload.ts (chrome.* shim) → ipcRenderer → message-router → backend RPC
```

`packages/ui` currently contains only fallback `LibraryPage` and `SettingsPage` implementations that render when the extension build is absent. The console source lives in `packages/extension/src/entrypoints/options` and depends on extension-internal `media-browser` components. The desktop therefore has two UI implementations of the same surfaces, one of which is a shim-hosted extension build.

Constraints for this change:

- Desktop and extension SHALL NOT import each other's code, and no shared console package is introduced.
- The extension keeps its own Options page unchanged.
- Desktop sections are separate `WebContentsView`s with independent React roots.
- The trusted bridge is `window.desktop`, typed by `packages/desktop/src/ipc/contract.ts`.
- Backend events (`config:updated`, `tags:updated`, `queue:updated`, media archive status, backend state) are broadcast to every section view.

## Goals / Non-Goals

**Goals:**

- Make `packages/ui` the sole implementation of the desktop console: media library, tag governance, tasks/archive, and settings.
- Render each console surface as its own desktop section page; add 标签 and 任务 destinations to the global rail.
- Access data directly through the typed `window.desktop` bridge; delete the `options://` protocol, `options-preload`, and `message-router`.
- Keep behavior parity with the current embedded console for the migrated surfaces.
- Keep 自动 / 亮色 / 暗色 theme support in the console, persisted locally.
- Enforce the UI/extension boundary so the two packages cannot regress into shared imports.

**Non-Goals:**

- Restyling the Home shell or its browser chrome for light mode.
- Deleting or changing the extension's Options page.
- Extracting a shared console package or moving console code into `vfs`, `ai`, or `app`.
- Migrating the Overview tab as a separate desktop section (首页 already hosts the browser).
- New backend RPC methods; the port adapts to the existing dispatcher surface.
- Redesigning the console's information architecture beyond splitting its tabs into rail sections.

## Decisions

### D1. Copy the console into `packages/ui`; do not share code

Port the required Options and media-browser modules into `packages/ui/src/console/` (data, hooks, views) and `packages/ui/src/sections/{library,tags,tasks,settings}/` (page entries). The extension copies remain untouched and are not referenced.

Rejected alternatives:

- Extract a shared workspace package: adds a third UI package and forces both hosts onto one runtime contract; explicitly excluded by the request.
- `ui` imports `extension` sources: keeps the coupling and the extension's `chrome.*`-oriented structure.
- Keep the current embedded bundle: permanent shim and build coupling.

Enforce with an ESLint `no-restricted-imports` boundary: `packages/ui` may not import `extension`, and `packages/extension` may not import `ui`.

Cost: duplicated maintenance. The design accepts this as the explicit price of the boundary; fixes to shared surfaces must be applied independently if both hosts need them.

### D2. Six section destinations, one console surface per page

The rail becomes 首页 · 媒体库 · 下载 · 标签 · 任务 · 设置.

| Section | Content |
|---|---|
| 首页 | Existing browser shell (unchanged) |
| 媒体库 | Ported masonry media library with active/trash views |
| 下载 | Existing `DownloadsPage` (unchanged) |
| 标签 | Ported tag governance card (system tags + AI tag vocabulary) |
| 任务 | Ported `MediaArchiveCard` + `TaskConsole` |
| 设置 | Ported AI settings, appearance, workspace, advanced diagnostics, and desktop controls |

The ported console does not render its own left navigation. The global rail is the sole navigation. Overview is not migrated as a section.

Rejected alternatives:

- One "控制台" section with internal tabs: produces double navigation alongside the rail and reintroduces embed-only layout branches.
- Keep only 媒体库/设置 and fold tags/tasks into them: hides existing console capabilities and makes the settings page excessively long.

Each section is its own `WebContentsView`, so React state is no longer shared across tabs. Cross-section updates are handled by backend event subscriptions and refetch-on-activation (D4).

### D3. Replace the chrome runtime with a UI-owned desktop adapter

Create `packages/ui/src/console/runtime.ts` with the same call semantics as the extension's `shared/extension-runtime.ts`, implemented over `window.desktop`:

| Console call | Desktop bridge |
|---|---|
| `sendRuntimeMessage({ type, ...params })` | `api.backendRequest(type, params)`; unwrap `{ ok, result: { success, data } }` |
| `listFiles` with `{ query }` | `api.backendRequest('listFiles', query)` |
| `getStats` | `api.backendRequest('getStats', {})` |
| `getQueueStatus` | `getQueueStatus` + `getSchedulerStatus` merged |
| `requeueAllTasks(taskTypes)` | fan out `requeueAll({ taskType })` and sum counts |
| `get-status` / `isVFSConnected` | `api.backendGetState().status === 'running'` |
| `checkOllamaHealth` | `api.backendRequest('checkOllamaHealth')` |
| `capture:get-session` | `api.captureGetState()` |
| `chrome.runtime.onMessage` | `api.onBackendEvent` |
| `chrome.storage.local` | `localStorage` |
| `chrome.downloads.download` | `api.download(url, filename)` |
| `__VFS_HTTP_BASE_URL__ = 'media://vfs'` | `api.backendGetInfo().httpBaseUrl` (or `media://vfs` where the page CSP permits it) |

The adapter exposes typed functions (`getConfig`, `updateConfig`, `listTags`, `renameTag`, `listFiles`, `listOllamaModels`, …) plus a `subscribeBackendEvent` hook. It SHALL NOT reproduce the `chrome.*` object. A copied shim would preserve the extension's message shapes but hide the host contract and keep the old indirection alive.

Behavior on backend failure: return a rejected promise or `{ success: false, error }`, and let the view show an explicit unavailable/error state. Never present stale data as current.

### D4. Live updates and section independence

Each section subscribes to `api.onBackendEvent` and refreshes the data it owns:

- `config:updated` → settings reloads config.
- `tags:updated` → tags and library reload tag vocabulary.
- `queue:updated`, `task:scheduler` → tasks reload queue status.
- Media archive status event → tasks reload archive card.
- `file:captured`, `file:trashed`, `file:restored`, `file:purged`, `trash:*` → library schedules a debounced reload.
- `backend state` → sections switch between connected/unavailable states.

Sections also refresh when they become visible again, because a detached view may have missed events while hidden. The current shared-React-state behavior is replaced by event-driven convergence.

### D5. Port scope and dependency changes

Port the minimum closure required by the non-Overview surfaces:

- Console: `App`-level settings, tag governance, `TaskConsole`, `MediaArchiveCard`, `MediaLibrary`, and the search/export helpers.
- Media components: `MediaDetail`, `VirtualMasonryGrid`, `MasonryItem`, `useColumnCount`, `useCombinedMedia`, `useHistoricalImages`, `utils/media`, and their CSS modules.
- Data helpers: `useOptionsData` equivalent, `useTaskQueue` equivalent, media search parsing/suggestions, media export.
- Skip `OverviewTab`, `CaptureStream`, `StatsSection`, and `StatusBar` unless a ported surface imports them.

Dependency and source adjustments:

- Add `@ant-design/icons`, `@virtuoso.dev/masonry`, and `fflate` to `packages/ui/package.json`; they are already used by the ported code.
- Drop `react-i18next` from the ported components and use the existing Chinese literal fallbacks; the desktop UI is Chinese-only today and this avoids adding an unused i18n stack.
- Keep the ported CSS modules; Vite already supports them and `vite-env.d.ts` declares `*.module.css`.
- Add Vite page inputs and `pages/*.html` for `tags` and `tasks`; update `library.html` and `desktop-settings.html` to the new entry points.
- Use a separate bundle chunk for the library page so the masonry/zip dependencies are not loaded by settings/tags/tasks.

### D6. Theme handling

The console keeps three modes (`auto` | `light` | `dark`) in a shared hook persisted under one `localStorage` key (for example `desktop-console-theme`). The hook:

- reads the saved mode and `prefers-color-scheme` at startup;
- applies `data-theme="light|dark"` to `document.documentElement` so the ported CSS variables resolve;
- passes the matching Ant Design algorithm to `ConfigProvider`;
- updates live when the system theme changes in `auto` mode;
- shares the same key across 媒体库 / 标签 / 任务 / 设置 so all console sections agree.

The Home shell and 下载 page keep the existing dark `DesktopTheme`. Light mode applies to console section pages only in this change; restyling the shell is a non-goal.

### D7. Desktop host simplification

- Extend `SectionId` to `'home' | 'library' | 'downloads' | 'tags' | 'tasks' | 'settings'` and add `tags` / `tasks` definitions with `preload: 'main'`.
- Change `library` and `settings` definitions to `preload: 'main'` and remove `optionsHash`.
- Delete `packages/desktop/src/options/preload.ts`, `options/protocol.ts`, and `options/message-router.ts`, plus `registerOptionsProtocol`, `EXTENSION_OPTIONS_HTML`, and `sectionUsesOptions`.
- Stop registering the `options` custom scheme.
- Keep `packages/extension` in the full `pnpm build` because the extension remains a product; only the desktop UI dependency on its build output is removed.
- Update `dev:desktop` to build `app` and launch `desktop`; it no longer needs `pnpm --filter extension build` for the UI. If the desktop packaging still ships the extension as an extra resource, leave that packaging concern to the extension product.
- Update `check-renderer-build.mjs` and `check-app-tabs.mjs` for the new page inventory and section list.

### D8. Failure states

- Backend unavailable in a console section → show an unavailable/disconnected state with a retry/refresh action; do not render cached rows as current.
- Failed save → show an error message and keep the previous value; do not optimistically mark the new value as saved.
- Missing media/thumbnail → show the component's existing fallback, not a blank page.
- No "Options bundle unavailable" fallback exists anymore; UI build failure is a build-time failure, not a runtime state.

## Risks / Trade-offs

- **Permanent duplication** → Accept and document the boundary; add lint rules; note that console fixes must be applied twice if both hosts need them.
- **Cross-section state drift** → Subscribe to backend events and refetch on activation; include an integration test that a settings save emits/reloads the expected state.
- **Adapter shape mismatch** → Unit-test each mapping (`listFiles`, `getStats`, queue merge, `requeueAllTasks`, status composition) against a fake bridge.
- **CSP/media regressions** → Extend each console page CSP for `img-src`/`media-src` on the backend origin (or `media://`), and verify thumbnails and video playback in a built run.
- **Theme CSS conflict** → Port the options CSS variables into a console-scoped stylesheet driven by `data-theme`; keep Ant Design tokens in sync with the same algorithm.
- **Bundle size on library page** → Split the library entry chunk; verify settings/tags/tasks do not pull masonry/zip code.
- **Dev-loop change breaks scripts** → Update root scripts, `check-renderer-build.mjs`, and docs in the same change; verify `pnpm build:ui`, `pnpm dev:desktop:ui`, and a packaged-style launch.
- **Rollback complexity (breaking path removal)** → Land the port and the host switch in ordered tasks; the old path remains intact until the switch task, so a git revert of the switch is a complete rollback.

## Migration Plan

1. Add the ui console foundation: runtime adapter, event hook, theme hook, page entries, and boundary lint.
2. Port tags, tasks/archive, and settings into ui sections and verify against the current embedded console.
3. Port the media library closure and its view model/tests.
4. Add `tags`/`tasks` to desktop routes, switch all section definitions to the main preload, and load the new ui pages.
5. Delete the options protocol/preload/router and the extension-build UI dependency; update scripts and docs.
6. Run `pnpm test`, `pnpm lint`, `pnpm build:ui`, the renderer check, and a manual desktop smoke test (library thumbnails, video playback, tag rename/merge, queue actions, settings save, theme switch, backend restart).
