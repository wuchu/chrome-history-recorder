## Context

The desktop shell (`packages/desktop`) composes a single `BaseWindow` from a trusted `chromeView` (toolbar + right chat sidebar) plus overlaid `WebContentsView`s. Today the browser tab strip carries both untrusted *page* tabs and trusted *app* tabs (`library` / `ai-settings` / `desktop-settings` / `downloads`, see `src/browser/app-routes.ts`). The trusted app tabs load the Extension Options React console (`options.html#library` / `#settings`), which itself renders a left AntD menu (概览/媒体库/标签/任务/设置).

That yields three competing navigation layers (console menu → tab strip → tab-scoped panels). The desired model is one app-level navigation with the browser demoted to a single destination:

- **首页 (Home)** = the browser: page-tab strip, address bar, active page view, bottom capture panel.
- **媒体库 / 下载 / 设置** = sibling section views.
- **Copilot chat** = global, always available, toggled top-right.

This design keeps the existing `WebContentsView` composition (no iframes/webviews) and reuses the built Options bundle for Library and Settings, minimizing new infrastructure.

## Goals / Non-Goals

**Goals:**
- One app-level navigation rail (首页/媒体库/下载/设置) as the sole navigation.
- Browser tabs become page-only and Home-only; the `app` tab kind is removed.
- Library renders the real masonry media library, full-bleed, without the console shell.
- Settings merges AI settings and desktop settings into one page via a small, reversible change.
- Copilot chat is global with a fixed top-right toggle; capture panel stays Home-only.
- Layout math stays deterministic and unit-tested across section × chat × capture × rail states.

**Non-Goals:**
- Rebuilding the Settings page as a standalone React app (deferred; first iteration reuses Options `#settings`).
- Re-homing the console's 概览 / 标签 / 任务 tabs in the desktop (temporarily unreachable from the desktop; the extension console keeps them).
- Replacing the capture engine, agent runtime, VFS storage, media protocol, or packaging.
- A separate always-on floating assistant; chat is a global right column, not a floating widget.
- Multi-window support.

## Decisions

### D1. Section model instead of app tabs
Introduce `SectionId = 'home' | 'library' | 'downloads' | 'settings'` with a single `activeSection`. `BrowserTabModel` keeps only `kind: 'page'` records (drop `kind: 'app'`, `APP_TAB_DEFINITIONS`, `openAppTab`). Section views live in a separate `Map<SectionId, SectionViewRuntime>` (view + appRoute/definition), created lazily and kept alive while detached — the same lifecycle app tabs already had.

*Alternatives:* keep app tabs and add a rail on top → doubles navigation, rejected. Make Home a section among peers but keep app tabs → still two models, rejected.

### D2. View composition & layout
`chromeView` stays full-window and underneath; it owns all persistent furniture. Content views are overlaid in computed rects that never overlap chrome furniture:

```
BaseWindow.contentView (bottom→top)
 ├─ chromeView          (full window: left rail, top bar, chat column, capture overlay host)
 ├─ active page view    (Home only)   { x: nav, y: homeTop, w: W-nav-chat, h: H-homeTop }
 ├─ active section view (non-Home)    { x: nav, y: sectionTop, w: W-nav-chat, h: H-sectionTop }
 └─ captureView         (Home only)   { x: nav, y: H-captureH, w: W-nav-chat, h: captureH }
```

New constants in `window/layout.ts`:

| Constant | Value | Notes |
|---|---|---|
| `NAV_WIDTH_COLLAPSED` | 56 | icon-only rail |
| `NAV_WIDTH_EXPANDED` | 200 | icon + label |
| `HOME_TOP` | 96 | existing tab strip + address row |
| `SECTION_TOP` | 44 | section title + top-right toggle clearance |
| `CHAT_WIDTH` | 360 | full-height chat column, right |
| `CAPTURE_HEIGHT` | 200 | unchanged |

Chat column is full-height (`y:0 .. H`) and sits to the right of the top bar. The chat toggle is a fixed top-right control in `chromeView`; because content always starts at `y ≥ SECTION_TOP`, the toggle is never covered. `computeLayout` returns `{ chrome, content }` plus `contentTop` and `navWidth`; `computeCaptureOverlay` gains `navWidth` on `x` and widths.

*Alternatives:* a full-width global top bar for all sections (adds 40px to Home) → rejected in favor of a slim section header only. Floating overlay toggle above content → impossible because content views render above `chromeView`.

### D3. Library UI = masonry MediaLibrary, embedded
The Library section loads the built Options bundle at `options://local/options.html#library` with a **desktop-embed** flag. In embed mode `App.tsx` renders no sider/menu and shows only the routed tab content; the Library route renders `MediaLibrary` (which uses `VirtualMasonryGrid`). If the Options bundle is missing, fall back to the local `library.html` grid.

*Alternatives:* the plain `renderer/library.html` CSS grid (not masonry, weaker features) → rejected as primary; a brand-new `media-browser` entrypoint HTML → larger build change, deferred.

### D4. Settings merge via the Options page (small change)
The Settings section loads `options://local/options.html#settings` in embed mode. `options-preload.ts` additionally exposes a `window.__desktopControls__` bridge (session info/profile, clear site data, launch-at-login, backend state/restart) and sets `window.__DESKTOP_EMBED__ = true`. `App.tsx`'s Settings tab appends a desktop-only card when that bridge exists. The old `desktop-settings.html` / `app-routes` entry is retired; the redundant "open 媒体库/AI 设置/下载" buttons disappear.

*Alternatives:* full standalone settings React app (B2, deferred); nested iframe of `#settings` inside a local settings shell (CSP/iframe complexity) → rejected.

### D5. Removing the console nav (A)
In embed mode the console hides its left menu; the global rail is the sole navigation. Hashing still routes each section to a fixed tab (`#library`, `#settings`). 概览/标签/任务 remain in the Extension console but are not reachable from the desktop in this change — accepted and recorded as a follow-up.

### D6. Global chat
The chat island (`dist/copilot.js`, `#copilot-root`) moves conceptually from a tab-scoped sidebar to a global right column rendered in `chromeView` for every section. The toggle is a fixed top-right button; open/closed persists in `app-preferences.json`. Existing copilot state/IPC is unchanged; only placement and the toggle location move.

### D7. Persistence & IPC
- `browser-session.json`: still page tabs only; restored into Home.
- `app-preferences.json`: add `activeSection` and `navCollapsed`; default Home / collapsed-on-narrow.
- New IPC: `sectionGetState` / `EVENTS.section` broadcast `{ activeSection, navCollapsed }`; `sectionActivate(section)`; `navSetCollapsed(bool)`. `openLibrary` maps to `sectionActivate('library')` for compatibility. Section views are trusted (options-preload or main preload), excluded from AI tab tools and capture targets, and never added to `BrowserTabModel`.

### D8. Capture scope
Switching away from Home hides the bottom capture panel but does not stop an in-flight capture or agent run; capture controls are only reachable from Home. Non-Home sections have no capturable page.

## Risks / Trade-offs

- **Chat column top jump avoided, but section header is thin.** → Keep chat full-height; sections get a 44px header; verify no overlap with content at the seam in layout tests.
- **Library/Settings depend on the built Options bundle.** → Fall back to `library.html` for Library and to a minimal settings shell if the bundle is absent; document the fallback.
- **Embedded console without nav loses 概览/标签/任务.** → Accepted; record as a follow-up change. The extension console remains the full-featured surface.
- **`__DESKTOP_EMBED__` / `__desktopControls__` globals leak into the extension build.** → Gate strictly on presence checks; the extension never sets them, so behavior is unchanged there.
- **Section views kept alive increase memory.** → Same as current app tabs; only up to three extra views.
- **Session restore after removing app tabs.** → Existing `browser-session.json` only stored page tabs, so no migration needed; app-tab state was never persisted.

## Migration Plan

1. Land layout/IPC + section model behind the existing behavior (app tabs still functional).
2. Switch the tab strip to page-only and add the rail; wire Home/section attach logic.
3. Enable embed mode + desktop controls in the Options bundle; point Library/Settings sections at it.
4. Remove `APP_TAB_DEFINITIONS`, `openAppTab`, the `☰` menu, and `desktop-settings.html`.
5. Rollback: revert the change; no persisted schema breaks (`activeSection`/`navCollapsed` are additive preferences, ignored by older builds).

## Open Questions

- Should desktop Settings also resurface 概览 / 标签 / 任务 (e.g., as settings sub-tabs) in a later change, or remain console-only?
- Do we eventually split the Options bundle per-entry (a dedicated `media-browser.html` / `settings.html`) to stop loading the whole console per section?
- Should the rail show 任务/标签 as first-class items if those features must be reachable from the desktop?
