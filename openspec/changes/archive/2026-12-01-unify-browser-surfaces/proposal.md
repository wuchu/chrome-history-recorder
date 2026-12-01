## Why

The app still mixes three UI surfaces: browser tabs, a multi-purpose right sidebar, and separate Options/Media Library windows. This makes the product feel fragmented, keeps the Copilot secondary, and duplicates event/IPC wiring across windows. The intended model is one browser window where secondary tools are tabs, chat is always at the right, and page-capture status lives in a collapsible bottom panel.

## What Changes

- Introduce **trusted app tabs** in the same tab strip as web pages. Open 媒体库, 设置, and 下载 as app tabs instead of `BrowserWindow`s; use singleton tabs and focus an existing tab when reopened.
- Remove the Options/Library `BrowserWindow` paths and their fallback window; `openLibrary` and related menu/action paths open or focus the corresponding app tab. Native save/file dialogs and DevTools remain exceptions.
- Make the **right sidebar Chat-only**: remove 捕获/下载/设置 secondary tabs from the sidebar, keep the conversation, compact tool activity, composer, and run controls.
- Add a **bottom capture panel** for the active page: default collapsed; expanded shows capture state/counters, start/stop, scan/save shortcuts, and recent capture events. The panel is hidden/disabled when the active tab is an app tab.
- Add a **global top-right toggle group** for the right Chat panel and bottom Capture panel. Toggling changes the content view bounds dynamically; open/closed state persists in preferences.
- App tabs are trusted, excluded from AI tools/capture/tab-control operations, and excluded from AI browser context. When the active tab is an app tab, Copilot uses the last active page tab or asks the user to choose.
- Reuse the existing Options routes for 媒体库/设置 (`options://...#library` / `#settings`); do not add a new Copilot-provider settings page in this change. Downloads becomes a small trusted app tab (or an equivalent app-tab route) using the existing download manager IPC.
- **BREAKING**: Remove the multi-purpose sidebar and separate Options/Library windows; `openLibrary` no longer opens a window.

## Capabilities

### New Capabilities

- `desktop-app-tabs`: Trusted in-window application pages (media library, settings, downloads) rendered as singleton browser tabs, with trusted preload/partition, tab lifecycle, address-bar behavior, and exclusion from untrusted content and AI tools.

### Modified Capabilities

- `desktop-browser-shell`: View composition and layout gain app tabs plus collapsible right/bottom panels; global toggles; dynamic bounds; BrowserWindow removal.
- `desktop-browser-copilot`: Copilot is the sole right-side panel, compact chat, app-tab context fallback, and no sidebar secondary sections.
- `desktop-capture-agent`: Capture progress is surfaced in the bottom panel for the active page; app tabs are not capturable.

## Impact

- **Main process**: remove Options/Library windows, add app-tab view creation/trusted IPC, update `isTrusted`/broadcast routing, dynamic layout, panel preferences, tab kind filtering for tools/capture, and open-or-focus app tab actions.
- **Renderer**: restructure the sidebar to Chat-only; add bottom capture panel and global top-right toggles; remove sidebar panel tabs and windows-era layout assumptions.
- **Tab/session model**: add `kind: page | app`, app routes/singletons, address-bar behavior, close/restore rules, and local trusted page for downloads.
- **Tests/docs**: layout unit tests for panel combinations, app-tab lifecycle/trust checks, chat/tab renderer checks, capture panel behavior, docs and manual checklist updates.
- **Unchanged**: capture engine, agent runtime/tools, storage schema, packaging, media protocol, and extension surfaces.
