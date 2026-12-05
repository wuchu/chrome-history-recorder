## Context

Home's chrome renderer receives `NavigationState.url` from the main process. `displayUrl()` currently maps `file://` pages to an empty string, so the production start page renders an empty address field, while the dev start page (`http://127.0.0.1:5173/pages/start.html`) leaks the Vite URL. Submitting that empty field is a no-op, and `about:blank` typed into the omnibox is rejected as `blocked-scheme` by `resolveOmniboxInput` and `normalizeNavigationUrl`.

The toolbar renders back/forward/reload, the address field, a conditional find bar, three inline zoom controls, and the Capture toggle. The zoom trio consumes toolbar width that the address field and find bar need.

## Goals / Non-Goals

**Goals:**
- A blank Home tab always shows `about:blank` in the address field in both dev and packaged runs.
- Confirming `about:blank` opens the built-in start page instead of surfacing an unsupported-address error.
- Find and zoom live behind one tools menu without changing their behavior, shortcuts, or the find bar itself.

**Non-Goals:**
- Making `about:` a generally navigable scheme; only the exact `about:blank` token is special-cased.
- Changing toolbar height, docked/floating chat layout, or the 96px content offset.
- Reworking the omnibox suggestion ranking beyond ignoring the start-page target.

## Decisions

### D1 — Map blank/start pages at the main-process display boundary

Extend `displayUrl()` in `packages/desktop/src/main.ts` to return `'about:blank'` for an empty URL, any `file://` URL, and the dev-server UI URL (`isUiDevUrl`). All chrome-facing state (`refreshNavigationState`, `tabState`, omnibox tab candidates) already routes through this helper, so one change keeps the address field, tab tooltips, and suggestions consistent.

Alternative: map in the UI's `elideUrl`. Rejected because the suggestion overlay and tab model are fed from main; two mapping sites would drift.

### D2 — Resolve `about:blank` as a distinct omnibox target kind

Add `{ kind: 'start'; disposition }` to `OmniboxTarget`. `resolveOmniboxInput` recognizes the trimmed, case-insensitive token `about:blank` before the scheme checks and returns that kind. `executeOmniboxTarget` executes it by loading `START_PAGE` through `loadUiPage` for the active tab, or by calling `createPageTab(null, 'user')` when the disposition is `newTab`, the active section is not Home, or no tab exists.

Alternatives: translating to a URL inside `normalizeNavigationUrl` was rejected because the start page has no real URL (dev server vs. packaged `file://`) and the http(s)-only scheme policy should stay narrow. Handling the string in the renderer was rejected because the renderer does not know the start-page location.

### D3 — Keep history and ranking boundaries unchanged

Only `kind: 'url'` targets are recorded as typed history; `start` targets are ignored. `rankOmniboxSuggestions` adds a default row only for `url` and `search` targets, so `about:blank` produces no synthetic suggestion and inline completion stays inert.

### D4 — Keep address submission on the keyboard

The toolbar SHALL NOT render a separate submit control. Enter (Alt+Enter for a new tab, Tab for inline completion) in the address field remains the only submission path, and the URL/search/start resolution already covers every typed input. This keeps the row free of a control that duplicates the field itself.

### D5 — Tools menu via antd Dropdown

The chrome page is wrapped in the themed `ConfigProvider`, so Shell can import `Dropdown` and `MoreOutlined`. The trigger is a 32×32 icon button (`id="more"`, `title="更多工具"`, `aria-label="更多工具"`) placed where the zoom trio was. Menu items, in order:

1. 页内查找 — `SearchOutlined`, shortcut ⌘F, calls the existing `openFindBar`.
2. 缩小 — `ZoomOutOutlined`, shortcut ⌘−, calls `changeZoom(-0.5)`.
3. 重置缩放 — text label `重置缩放 (${percent}%)`, shortcut ⌘0, calls `resetZoom`.
4. 放大 — `ZoomInOutlined`, shortcut ⌘+, calls `changeZoom(0.5)`.

Shortcut hints render as muted trailing text inside the item label (`extra` or a styled span), keeping labels as the accessible names. The menu closes after activation; zoom changes apply in place and the reset label reads from the live `ZoomState`.

Alternative: a hand-rolled popover. Rejected for accessibility, focus handling, and theme consistency that `Dropdown` already provides.

### D6 — Publish the display URL on navigation events

`did-navigate` and `did-navigate-in-page` currently publish the raw URL before `refreshNavigationState` recomputes it, which would flash the dev/file start-page URL. Both handlers publish `displayUrl(contents)` instead. Error pages are unaffected because their navigation events are guarded by `loadingErrorPage`.

### D7 — CSS cleanup stays local to the toolbar

Add a shared rule for `#go`/`#more` (32px square, no horizontal padding, centered icon), remove the `#zoom-out`/`#zoom-in` entries from the icon sizing rule and the `#zoom-reset` width rule. `.toolbar-row`, find-bar styles, and the docked-chat boundary rule are unchanged.

## Risks / Trade-offs

- [Any internal `file://` or Vite page now displays `about:blank`] → The only such pages are the start page and the error page; the error page's URL is published from `lastFailedUrl` under the `loadingErrorPage` guard, so failed web URLs stay visible.
- [Entering `about:blank` is no longer an error even though `normalizeNavigationUrl` still rejects the scheme] → The special case lives in `resolveOmniboxInput` and returns a dedicated kind; every other `about:` input still returns `blocked-scheme`.
- [Find bar and tools menu compete for toolbar width in narrow/docked layouts] → The menu replaces three buttons, netting more width; opening find still shrinks the address field only, as today.
- [Alt+Enter on `about:blank` opens another start-page tab] → Consistent with every other target's new-tab disposition and costs nothing.
- [Shortcut hints may drift from the native menu] → Hints reference ⌘F/⌘−/⌘0/⌘+ that are already handled by `menu.ts` and the Shell key handler; tasks include a manual check.

## Migration Plan

No data, session, or protocol format changes. Existing saved sessions restore unchanged; start-page tabs simply display `about:blank`. Rollback is a straight revert of the commit.

## Open Questions

None.
