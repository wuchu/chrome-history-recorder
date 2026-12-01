## Why

The desktop app currently mixes three navigation layers: the Options console's own left menu (概览/媒体库/标签/任务/设置), the browser tab strip where trusted "app tabs" and web pages sit side by side, and the tab-scoped right chat / bottom capture panels. This makes "navigation" and "browsing" the same thing, so browser tabs feel overloaded and the product reads as fragmented.

A single, explicit application-level navigation rail makes the mental model crisp: the app has four top-level destinations, and the browser (with its tabs, chat, and capture panel) is simply the first one — Home.

## What Changes

- Introduce a persistent, collapsible **left navigation rail** as the single app-level navigation: **首页 / 媒体库 / 下载 / 设置**.
- **首页 (Home)** becomes the only place with a browser: horizontal page-tab strip, address bar, the active page view, and the collapsible bottom capture panel. Browser tabs now exist purely to browse external web pages.
- **BREAKING**: Remove the "app tab" concept. 媒体库 / 下载 / 设置 render as **section views**, not entries in the browser tab strip. `BrowserTabModel` and the tab strip become page-only; section views are singleton surfaces kept alive while detached.
- **媒体库** section renders the real masonry media library (`VirtualMasonryGrid` / `MediaLibrary`) full-bleed, without the Options console's surrounding shell.
- **设置** section merges AI settings and desktop settings onto one page. First iteration reuses the existing Options `#settings` page and appends desktop controls (session/profile, launch-at-login, backend restart) through the desktop preload bridge; deeper migration is deferred.
- **下载** stays a standalone section, retaining the existing download manager IPC.
- The Options console's own left navigation buttons are removed in the desktop embed — the global rail is the sole navigation. Redundant "open 媒体库/AI 设置/下载" buttons on the desktop settings page are removed.
- The **copilot chat becomes global**: it is available in every section, toggled from a control anchored at the top-right of the window, rather than being a Home/tab-scoped right panel. The bottom capture panel stays Home-only.
- Remove the toolbar `☰` app-page popup menu (superseded by the rail).

## Capabilities

### New Capabilities
- `desktop-global-navigation`: The persistent left navigation rail, its four sections (Home, Media Library, Downloads, Settings), singleton section views, default/active-section selection, collapsibility, persistence, and the rule that browser tabs belong to Home only.

### Modified Capabilities
- `desktop-browser-shell`: Window composition gains a left rail and a global top control bar; the toolbar, tab strip, address bar, and capture panel become Home-only; per-section content bounds are computed from rail width, chat width, and section type.
- `desktop-app-tabs`: Trusted application surfaces (Library/Downloads/Settings) are redefined from tab-strip app tabs into navigation section views; Settings consolidation and the browser-library masonry UI are specified here.
- `desktop-browser-copilot`: Copilot chat becomes a global panel available across all sections and toggled from the global top-right control, no longer scoped to the active tab strip.
- `desktop-copilot-react-island`: The chat island mounts globally and persists across section switches; its toggle lives in the global top-right control group.
- `desktop-capture-agent`: The bottom Capture panel is scoped to Home; outside Home there is no capturable page and no panel.

## Impact

- **Main process** (`packages/desktop/src/main.ts`): add active-section state and IPC; replace `openAppTab`/`APP_TAB_DEFINITIONS` with section-view management; extend `computeLayout` with rail width and section type; make browser tabs page-only; wire global chat panel bounds; persist active section and rail collapsed state.
- **Window/layout** (`packages/desktop/src/window/layout.ts`): new `navWidth` constant and section-aware content rects; capture overlay inset by rail; chat inset applied in all sections.
- **Renderer** (`packages/desktop/renderer/index.html`, `app.js`, `styles.css`): nav rail DOM + active-section styling, global top control bar with chat toggle, hide toolbar/sidebar/capture outside Home; remove `☰` menu and legacy hidden sidebar sections.
- **Preload/IPC** (`src/preload.ts`, `src/options-preload.ts`, `src/ipc/contract.ts`): expose session/profile, launch-at-login, and backend restart to the embedded Options settings page; provide a desktop-embed flag so the console hides its own left nav.
- **Extension Options app** (`packages/extension/src/entrypoints/options/App.tsx`): support an embedded/no-nav mode and add a desktop-only settings card; TypeScript types for the extended bridge.
- **Media library**: load the masonry library UI (`MediaLibrary` / `VirtualMasonryGrid`) as the Library section; avoid the plain `library.html` grid for the primary path.
- **Tests/docs**: layout unit tests for section × chat × capture combinations; section singleton/lifecycle and IPC trust tests; update `packages/desktop/README.md`, `ARCHITECTURE.md`, and the manual checklist.
- **Unchanged**: capture engine, agent runtime/tools, VFS storage schema, media protocol, and packaging.
