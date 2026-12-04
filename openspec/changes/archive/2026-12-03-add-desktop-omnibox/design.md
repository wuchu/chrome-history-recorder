## Context

The desktop Home address bar is a plain controlled input in the trusted chrome view (`packages/ui/src/shell/Shell.tsx`). Enter calls `window.desktop.navigate(raw)`, and the main process funnels every submission through `normalizeNavigationUrl` (`packages/desktop/src/ipc/contract.ts`), which only accepts strings that parse as `http(s)` after a `https://` prefix. There is no browsing history, no suggestion data, no search fallback, no IME guard, and no URL display elision. `localhost:3000` becomes `https://localhost:3000`, and phrases with spaces return `invalid-url` while the renderer ignores the result.

The window composes views in this z-order (`packages/desktop/src/main.ts`): the full-window chrome view is added first, page content views are added after it, and the capture overlay is added last. Therefore any dropdown rendered inside the chrome view below the 96px Home chrome is painted underneath the page view. The capture overlay (`ensureCaptureView` / `layoutCaptureOverlay` / `raiseChildView`) is the existing precedent for a trusted `WebContentsView` that floats above page content and owns only its rectangle.

Constraints:

- `ui` and `extension` must not import each other; `ui` owns all desktop HTML entries and is built by Vite into the desktop renderer output.
- `normalizeNavigationUrl` is also used by security (`security.ts`) and agent browser tools; it must stay strict.
- The main process already uses `better-sqlite3-electron` through `loadElectronDatabaseConstructor` (`agent/native.ts`) with test doubles using Node `better-sqlite3`.
- Only one page content view is attached at a time; the chrome view remains full-window; the capture overlay is Home-only.
- The address bar is visible only on Home; sections and app tabs own their own controls.

## Goals / Non-Goals

**Goals:**

- Address-bar input resolves to either a URL or a Google search; ordinary typing always does something useful.
- A Chrome-like suggestion list from open page tabs and persisted browsing history, with ranking, default action row, inline completion, keyboard and mouse interaction.
- The suggestion list floats over page content without resizing, reflowing, or temporarily hiding the page.
- Browsing history persists locally in SQLite under `userData`, is bounded, and can be cleared and edited.
- URL display and editing behave like a browser omnibox when focused and when blurred.
- Keep the strict navigation guard, agent tools, and media pipeline untouched.

**Non-Goals:**

- Bookmarks, remote search suggestions, calculator/unit-conversion answers, tab-to-search keywords, custom site search, or `@history`/`@tabs` chips.
- Incognito/private profiles, multi-profile history, or history sync.
- Recording page content, form data, or non-URL metadata.
- Rewriting the media library search or the in-page find bar.
- Changing agent-owned tab behavior or allowing agent tools to use the omnibox resolver.

## Decisions

### D1: A dedicated omnibox overlay view, not a CSS overlay

The suggestion list renders in a new trusted `WebContentsView` added after the page content view, mirroring the capture overlay lifecycle. It is prepared hidden when the window is created, positioned directly below the address field, and toggled with `setVisible` only while suggestions exist. It is not added or removed during typing: adding a `WebContentsView` can move focus on macOS, which would blur the address field and overwrite the draft.

Why not the alternatives:

- **Render inside the chrome view** → the page content view paints over everything below the 96px chrome (view order).
- **Raise the chrome view and make it transparent** → avoids reflow but captures all mouse input across the whole window and relies on transparent `WebContentsView` compositing.
- **Shrink/move the page content view** → the page reflows on every suggestion list open, which is especially disruptive for media pages and video playback.

The overlay view is trusted (`persist:ui` partition, main preload, context isolation, no node integration) and is hardened like the chrome/capture views. It may only render sanitized suggestion DTOs and has no navigation or popup paths.

Z-order target: page content < capture overlay < omnibox overlay. The omnibox overlay re-raises itself after being shown and after any layout pass that re-adds other views.

Bounds are driven by the address field's rectangle. The chrome renderer reports `getBoundingClientRect()` for the input through IPC whenever it is focused, when the window resizes, and when the rail/chat state changes. The main process sets:

```
x = rect.x
y = rect.bottom
width = rect.width
height = min(rowCount * 36 + 8, 320)
```

and clamps the rectangle to the window. A `ResizeObserver` on the address input keeps this current. The overlay page itself does not measure or report height; row height is a fixed constant so main can position before the page finishes layout.

### D2: Input resolution is separate from navigation safety

Add a pure `resolveOmniboxInput(raw, options)` in `packages/desktop/src/browser/omnibox.ts` used only by user address-bar submissions:

```ts
type OmniboxTarget =
  | { kind: 'url'; url: string; disposition: 'current' | 'newTab' }
  | { kind: 'search'; url: string; query: string; disposition: 'current' | 'newTab' }
  | { kind: 'invalid'; reason: 'empty' | 'blocked-scheme' };
```

Classification order:

1. Empty/whitespace → `invalid: empty` (renderer no-ops).
2. Explicit `http(s)://` → URL.
3. Known dangerous schemes (`javascript:`, `data:`, `file:`, `vbscript:`) → `invalid: blocked-scheme`.
4. `localhost`, `127.0.0.1`, `[::1]`, IPv4, or IPv6 literal (optional port/path) → **http** URL.
5. Input containing whitespace → search.
6. Input containing a dot with a plausible hostname/TLD (optional port/path) → https URL.
7. Anything else → search.
8. `Cmd/Ctrl+Enter` forces URL semantics: add `https://` (or `http://` for localhost/IP) and append `.com` when the host has no dot.
9. `Alt+Enter` sets `disposition: 'newTab'` for either result kind.

Search URLs use the configured engine template (Google by default):

```
https://www.google.com/search?q=${encodeURIComponent(query)}
```

The resolver output is still passed through `normalizeNavigationUrl` before load, so a resolver bug cannot bypass the security allowlist. `normalizeNavigationUrl`, `isAllowedNavigationUrl`, and all agent-tool paths remain unchanged.

`navigate(raw)` becomes `navigate(raw, { newTab?: boolean })` and uses the resolver. `createPageTab` keeps its strict URL-only contract; `Alt+Enter` resolves first and then creates a tab with the resolved URL. `tabCreate` from the UI is unchanged.

### D3: History lives in its own SQLite database

`packages/desktop/src/browser/history-store.ts` owns a bounded browsing history in `userData/omnibox-history.db`, separate from the media VFS and agent databases. The store takes an injected `Database` constructor like `run-store` so Vitest can use the Node ABI copy.

Schema:

```sql
CREATE TABLE IF NOT EXISTS history (
  url         TEXT PRIMARY KEY,
  title       TEXT NOT NULL DEFAULT '',
  visit_count INTEGER NOT NULL DEFAULT 1,
  typed_count INTEGER NOT NULL DEFAULT 0,
  last_visit  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS history_last_visit ON history(last_visit DESC);
```

Recording rules:

- On `did-navigate` (main frame, committed, no loading-error page): record http(s) URLs only.
- Skip internal UI pages (bundled `file://` UI and the dev UI origin) using the same filter as session restore.
- Record user-owned page tabs only; the pinned agent tab is excluded so automated browsing does not flood suggestions.
- On `page-title-updated`, update the stored title for the active URL.
- Increment `typed_count` only when the user directly submits a resolved URL from the address bar, not when accepting a history/tab suggestion.
- Upsert with `visit_count = visit_count + 1`, keeping a non-empty existing title if the new one is empty.
- Prune asynchronously after writes once the row count exceeds 5000, keeping the 5000 most recently visited rows.
- If the database cannot open, log a warning and degrade to open-tab suggestions plus the default action row; the address bar must still work.

Store API: `recordVisit`, `recordTitle`, `recordTyped`, `search(query, limit)`, `recent(limit)`, `remove(url)`, `clear`, `close`. Queries fetch at most ~50 candidates and rank in TypeScript.

### D4: Ranking and suggestion model

`rankOmniboxSuggestions({ query, history, tabs, engine })` is pure and unit-testable. Suggestion DTO:

```ts
type OmniboxSuggestion = {
  id: string;
  kind: 'search' | 'url' | 'tab' | 'history';
  title: string;
  url?: string;
  tabId?: string;
  subtitle?: string;
  inline?: string;      // completion suffix for the best URL/history row
};
```

Rules:

- The first row is always the default action: `搜索 Google: <query>` for search input, `打开 <display host>` for URL input. With an empty query it is omitted.
- Open page tabs are matched by title and URL and ranked highly; selecting one activates the existing tab instead of navigating.
- History rows are matched by title, host, and URL tokens.
- Deduplicate by URL across tab/history, preferring the tab row.
- Limit to 8 rows total. Empty query returns up to 3 open tabs and 5 recent history rows.
- Scoring:

```
score = 40 * hostPrefixMatch
      + 20 * titlePrefixMatch
      + 10 * tokenMatchesInUrl
      + 8  * typedCount
      + 5  * log2(visitCount + 1)
      + recencyBoost(lastVisit)   // exponential, 7-day half-life
```

- Matching is case-insensitive; multi-token queries require every token to match the title or URL (AND).
- Inline completion applies only to the highest-ranked `url` or `history` row: when the user's typed text is a prefix of the suggestion's user-friendly URL form (scheme/`www.`/trailing slash ignored), return the remaining suffix. Search rows never inline-complete.

### D5: Keyboard, focus, and the overlay handshake

The address input keeps keyboard focus and IME ownership; the overlay view is display-plus-mouse only.

- The chrome renderer debounces input changes (~100ms), skips queries while `isComposing`, and calls `omniboxQuery({ query, rect })`.
- The main process resolves + ranks, returns `{ suggestions, inline }` to the chrome renderer, and pushes the same rows to the overlay view.
- Up/Down update a local selected index in the chrome renderer and send `omniboxHighlight(index)` so the overlay highlights the same row. Enter accepts the selected row; Tab accepts the inline completion (or the selected row if no inline); Escape closes.
- Clicking a row in the overlay sends `omniboxAccept({ index })` back to main. Clicking anywhere else in the overlay closes it.
- Blur does not close immediately: a ~150ms timer gives an overlay click time to arrive. Focus returning cancels the timer; the timer resets the field to the committed URL only if focus did not return.
- A focus bounce from the overlay never overwrites an active draft: if the typed prefix still differs from the committed URL, focus early-returns without re-selecting or resetting the field.
- Inline completion applies only when the field still equals the typed prefix and the caret is at the end. Backspace/Delete set a suppression flag for that edit cycle, so a deletion is never immediately re-completed and re-selected; typing a printable key re-enables completion.
- Closing also happens on Escape, navigation, tab/section switch, window blur, and an empty result set.
- After accepting a suggestion or navigating, the overlay hides before the navigation state update is broadcast.
- Enter during IME composition never submits and never queries.

IPC additions (names indicative, final names follow `IPC` in `contract.ts`): `omniboxQuery`, `omniboxAccept`, `omniboxHighlight`, `omniboxClose`, `omniboxRemoveHistory`, `omniboxClearHistory`, plus an `omniboxResults` event for the overlay. Sender validation accepts only the chrome view and the omnibox overlay view.

### D6: Address-field display behavior

The shell keeps `draft`, `focused`, and `typedPrefix` state:

- Focus: fill the field with the full current URL and select all.
- Blur: replace the field with `elideUrl(url)` (drop `https://`, `http://`, leading `www.`, and a trailing `/`).
- While focused, navigation updates do not overwrite the draft; while blurred they do.
- Escape while focused: if the draft differs from the current URL, restore the full URL and select it; a second Escape blurs.
- The typed prefix is tracked separately from the displayed (inline-completed) value so completion suffixes are not fed back into queries as typed text.

`elideUrl` is a small pure function in the UI package (`src/shell/url-display.ts`) with unit tests.

### D7: Search engine preference

`AppPreferences` gains `searchEngine: 'google'`, defaulting to Google for fresh and existing profiles. Engine templates live in main as a fixed allowlist of https templates, and an unknown persisted value falls back to Google. The settings section adds a compact engine selector and a "清除浏览历史" action. Remote search suggestions are not part of this change.

### D8: Failure and lifecycle behavior

- History store opens lazily on app ready and closes on quit; a failure only degrades suggestions.
- The overlay view is created once on first use and reused; it is never created for section or app-tab surfaces.
- If the overlay fails to load, log and close it; the address bar still navigates and searches.
- The overlay is not focusable for typing and never receives application shortcuts; page shortcuts (`Cmd+L`, `Cmd+R`, back/forward) continue to route to the chrome UI.

## Risks / Trade-offs

- **Overlay steals focus from the address input when clicked** → close on blur is delayed ~150ms and the overlay reports acceptance over IPC; add an Electron check that clicking a suggestion accepts it on the first click.
- **Window/view bounds drift on resize, rail toggle, or chat toggle** → re-report the input rect with a `ResizeObserver` and reposition on every layout pass; close as a safe fallback.
- **IME composition triggers a premature query or navigation** → guard `nativeEvent.isComposing`/composition events in both the query and submit paths; test with Japanese/Chinese composition.
- **Ranking degrades as history grows** → hard candidate limit, indexed `last_visit`, bounded 5000-row store, prune after writes.
- **Agent navigation pollutes suggestions** → record user-owned page tabs only.
- **Overlay IPC expands the trusted surface** → validate sender identity, accept only indices/query strings, and never evaluate content sent by the overlay.
- **Transparent/raised alternatives are tempting later** → document the view-order constraint so a future change does not re-introduce the CSS overlay.
- **A bare word now searches instead of being treated as a host** → this is the intended Chrome behavior; the default action row makes the outcome explicit before Enter.
- **Accessibility split across documents** → the shell owns the combobox roles and live region; the overlay is a visual listbox. Full `aria-activedescendant` across views is out of scope.

## Migration Plan

1. Land the pure resolver/ranking/elision modules and tests first (no behavior change until wired).
2. Add the history store and recording hooks; the DB is created on first run and is optional at runtime.
3. Add IPC/preload types and conformance tests.
4. Add the overlay view host and the `omnibox` Vite entry; show it only after the address field reports a rectangle.
5. Wire the shell input (query, keyboard, inline completion, display elision, shortcuts) and switch `navigate` to the resolver.
6. Add the engine preference and settings controls.
7. Rollback is additive: remove the overlay entry/handlers and keep the DB file; restore the previous URL-only `navigate` path. No schema migration or existing-data rewrite is required.

## Open Questions

- Should accepting a search suggestion in the future support `Alt+Enter` opening the search in a new tab? (The resolver supports the disposition; the UI can add it later.)
- Is a per-profile history browser/settings page needed beyond the clear action? Not in this change.
