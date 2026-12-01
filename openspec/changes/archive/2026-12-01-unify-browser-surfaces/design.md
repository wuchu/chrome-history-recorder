## Context

The Copilot change removed the Agent tab and made the right sidebar chat-first, but the app still has three surfaces: browser tabs, a multi-purpose right sidebar, and separate Options/Media Library BrowserWindows. Layout is fixed (`TOOLBAR_HEIGHT` + `SIDEBAR_WIDTH`), so there is no bottom panel or collapse behavior. The desired product is one window: secondary tools become tabs, chat stays at the right, and page-capture status sits at the bottom.

## Goals / Non-Goals

**Goals:**

- One window; 媒体库/设置/下载 open as trusted app tabs, not BrowserWindows.
- Chat-only right panel with compact conversation UI and collapse toggle.
- Bottom Capture panel, default collapsed, tied to the active page tab.
- Global top-right toggle group for right/bottom panels; dynamic content bounds; persisted state.
- App tabs excluded from AI tab tools, capture, session restore, and untrusted page isolation.
- Reuse the existing Options routes and download IPC; no new Copilot provider settings page.

**Non-Goals:**

- New Copilot provider/Keychain settings UI.
- Reworking agent tools, chat persistence, capture engine, packaging, or media protocol.
- Docking DevTools into the layout; it remains a developer exception.
- Per-app-tab chat threads or multiple concurrent chat panels.

## Decisions

### D1: Add a trusted app-tab kind

`TabRuntime.kind` becomes `'page' | 'app'` (the unused agent branch is removed). App tabs use:

- `partition: persist:ui`
- the app-approved preload (`options-preload` for Options routes; main preload for the downloads page)
- navigation restricted to an application route allowlist
- popup/new-window denied
- no page `will-navigate` popup navigation or web-content hardening assumptions

`BrowserTabState` gains `appRoute: 'library' | 'settings' | 'downloads' | null` and keeps `owner: 'user'`. App tabs are user-owned and never AI-owned.

### D2: App routes are singletons

A registry maps route IDs to titles and URLs:

| Route | Title | View |
| --- | --- | --- |
| `library` | 媒体库 | `options://local/options.html#library` |
| `settings` | 设置 | `options://local/options.html#settings` |
| `downloads` | 下载 | trusted local downloads page using the main preload |

Opening an existing route activates its tab; it does not create a duplicate. Closing destroys the `WebContentsView`; the next open recreates it. App tabs are not restored from browser session state.

### D3: Remove Options/Library BrowserWindows

Delete `optionsWindow`, `libraryWindow`, `openOptionsWindow`, and `openFallbackLibraryWindow`. `openLibrary` and menu/action paths call `openAppTab('library')`. Broadcasts continue to chrome and app-tab contents; `isTrusted` accepts app-tab webContents. Native save/file dialogs and detached DevTools remain exceptions because they are OS/developer surfaces, not product windows.

If the built Options UI is missing, show an in-app error (or a minimal local fallback app page) rather than spawning a window.

### D4: Dynamic panel layout

`computeLayout` becomes:

```ts
computeLayout(size, { chatOpen, captureOpen })
```

- `TOOLBAR_HEIGHT = 96`
- `CHAT_WIDTH = 360`
- `CAPTURE_HEIGHT = 200`
- content width = `width - (chatOpen ? CHAT_WIDTH : 0)`
- content height = `height - TOOLBAR_HEIGHT - (captureOpen ? CAPTURE_HEIGHT : 0)`

The chrome view stays full-window. The renderer positions the right panel and bottom panel; main sets content-view bounds from the same options. Resize and toggle both call `layout()`. Panel state is stored in `app-preferences.json` and applied at startup: chat open, capture closed by default on a fresh profile.

### D5: Global top-right toggles and chat-only sidebar

The toolbar's far right gains a compact toggle group:

```
[ Chat icon ][ Capture icon ]   (active/inactive states, tooltips)
```

The right sidebar contains only Copilot: context chip, conversation, compact status strip, composer. Remove the 捕获/下载/设置 secondary sidebar tabs. Tool activity stays as one-line expandable rows. Downloads moves to its app tab; Capture moves to the bottom panel; Options settings/media library are app tabs.

### D6: Bottom Capture panel

The bottom panel is a page-scoped capture console:

- active page title/url and capture status
- step/saved/skipped/failed counters
- start/stop, video mode, gap fill, scan, save selected
- compact candidate strip (thumbnails/checkboxes) when a scan exists
- recent capture events (last ~5, expandable)

When the active tab is an app tab, the panel shows "当前标签不是网页" and disables controls. Opening the app tab does not stop an ongoing capture run on a page; the panel only reflects the active page.

### D7: App tabs and AI boundaries

- `tabs_list/open/activate/close` operate on page tabs only.
- Browser/media tools resolve an explicit page-tab ID or the active page tab. If the active tab is an app tab, resolve the last active page tab (`lastPageTabId`) and include that in chat context; if no page tab exists, return a structured "choose a page" error.
- Capture controls and sign-in/takeover monitor ignore app tabs.
- The address bar shows the app label and is read-only. Submitting a URL while an app tab is active opens a new page tab rather than navigating the app view.
- App tabs are excluded from `browser-session.json` and tab restore.

### D8: Session and lifecycle

App tabs stay alive while detached (like page tabs), are closed by the user, and are not restored after restart. Page session restore keeps its existing v2 format. `lastPageTabId` tracks the last user page tab even while an app tab is active.

### D9: Options UI navigation trade-off

The existing Options React UI keeps its internal tabs (概览/媒体库/标签/任务/设置). Opening `#library` or `#settings` app tabs still shows that internal navigation, creating browser-tab + in-page-tab navigation. This is accepted for the first iteration to avoid rewriting Options. A later change can hide internal navigation for embedded routes or split pages.

## Risks / Trade-offs

- **Trusted app tab leaks IPC to web content** → separate view configuration and route allowlist; never use app-tab webPreferences for page tabs; validate senders.
- **Existing broadcast/window code assumes BrowserWindows** → replace window loops with app-tab contents and add tests for trusted sender checks.
- **Dynamic layout regressions** → unit-test every panel combination, tiny windows, and fractional sizes; keep content bounds non-negative.
- **Options UI relies on a window-sized layout** → app tab is still a full content area; verify responsive behavior at reduced widths when both panels open.
- **App tab navigation by address bar** → address is read-only for app tabs; URL submission creates a page tab.
- **Capture panel has too many controls at 200px** → keep candidate strip scrollable and recent events collapsed; complete capture UI stays in the panel rather than a new window.
- **Detached DevTools remains a second window** → documented developer exception; no product settings/library windows.
- **App tabs not restored** → intentional; reopen via buttons/menu to avoid resurrecting settings/media library unexpectedly.

## Migration Plan

1. Add app-tab kind/route registry and trusted view configuration.
2. Replace Options/Library windows and update broadcast/trusted IPC.
3. Introduce dynamic layout and panel preferences/toggles; move capture UI to the bottom panel.
4. Simplify the sidebar to Chat-only and add the downloads app page.
5. Enforce app-tab exclusions in tools/capture/session, update checks/docs, package smoke.
6. Rollback by reinstalling the previous release; app tabs are additive and no new database schema is introduced.

## Open Questions

Resolved defaults for this change:

- Two primary app tabs (媒体库/设置) plus a downloads app page; all singleton.
- Reuse existing Options routes; no new Copilot provider settings page yet.
- Bottom panel is status + quick controls, not a full media library.
- Detached DevTools is an accepted developer-tool exception.
