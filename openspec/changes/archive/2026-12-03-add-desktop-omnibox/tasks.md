## 1. Omnibox core

- [x] 1.1 Add `packages/desktop/src/browser/omnibox.ts` with `OmniboxTarget`, the engine template allowlist, and a pure `resolveOmniboxInput(raw, options)`.
- [x] 1.2 Implement classification: explicit `http(s)`, blocked schemes, `localhost`/IPv4/IPv6 → `http`, whitespace → search, plausible hostname → `https`, otherwise Google search.
- [x] 1.3 Implement `Cmd/Ctrl+Enter` URL forcing with `.com` completion and `Alt+Enter` new-tab disposition.
- [x] 1.4 Keep `normalizeNavigationUrl` unchanged and pass every resolved URL through it before loading.
- [x] 1.5 Add `packages/ui/src/shell/url-display.ts` with a pure `elideUrl` helper (strip scheme, `www.`, trailing slash).
- [x] 1.6 Add unit tests for all resolver branches, blocked schemes, disposal, encoding, and `elideUrl`.

## 2. Browsing history store

- [x] 2.1 Add `packages/desktop/src/browser/history-store.ts` using an injected `better-sqlite3` constructor and the `userData/omnibox-history.db` path; open lazily and close on quit.
- [x] 2.2 Create the `history` table and `last_visit` index; implement `recordVisit`, `recordTitle`, `recordTyped`, `search`, `recent`, `remove`, `clear`, and `close`.
- [x] 2.3 Implement the 5000-row prune after writes while keeping the most recently visited entries.
- [x] 2.4 Hook `did-navigate` and `page-title-updated` in `main.ts`; record committed main-frame `http(s)` navigations only for user-owned page tabs.
- [x] 2.5 Exclude internal UI pages, the dev UI origin, non-http schemes, error pages, and agent-owned tabs from recording.
- [x] 2.6 Increment `typed_count` only when the user directly submits a resolved URL, not when accepting a suggestion.
- [x] 2.7 Degrade to tab suggestions plus the default action row when the database fails to open or write.
- [x] 2.8 Add store tests with the Node `better-sqlite3` constructor covering upsert, title merge, prune, delete, clear, and failure handling.

## 3. Suggestion ranking

- [x] 3.1 Define `OmniboxSuggestion` and result types in the shared IPC contract.
- [x] 3.2 Add a pure `rankOmniboxSuggestions` module that builds the default action row, open-tab rows, and history rows with the documented scoring.
- [x] 3.3 Implement case-insensitive multi-token matching, URL deduplication preferring tabs, the eight-row limit, and the empty-query recent list.
- [x] 3.4 Implement the inline-completion rule for the best URL/history row only, returning a suffix against the friendly URL form.
- [x] 3.5 Add unit tests for ranking order, dedupe, prefix/token matching, recency/typed boosts, empty queries, and inline eligibility.

## 4. IPC and bridge

- [x] 4.1 Add omnibox IPC channel names and payload types to `packages/desktop/src/ipc/contract.ts` (`query`, `accept`, `highlight`, `close`, `remove-history`, `clear-history`, results event).
- [x] 4.2 Implement `ipcMain` handlers that validate the sender as the chrome view or the omnibox overlay and compose resolver + store + open tabs + ranking.
- [x] 4.3 Add `navigate(raw, { newTab })` and route address-bar submissions through the resolver while keeping agent tools on `normalizeNavigationUrl`.
- [x] 4.4 Expose the new methods/events in `packages/desktop/src/preload.ts` and mirror them in `packages/ui/src/bridge/types.ts`.
- [x] 4.5 Update the preload/UI conformance test for the new surface.

## 5. Omnibox overlay view

- [x] 5.1 Add `ensureOmniboxView()` in `main.ts` using the trusted `persist:ui` partition, the main preload, context isolation, and the existing view-hardening path.
- [x] 5.2 Implement show/hide: set bounds from the reported address-field rectangle, attach above content, and re-raise above the capture overlay.
- [x] 5.3 Reposition on window resize, rail toggle, and Chat/Capture toggle; close when the rectangle is invalid or the overlay cannot load.
- [x] 5.4 Close the overlay on section/tab change, navigation start, window blur, Escape, and empty results.
- [x] 5.5 Add the `omnibox` Vite entry (`packages/ui/pages/omnibox.html`, `packages/ui/src/omnibox/main.tsx`) and register it in `vite.config.mts`.
- [x] 5.6 Build the React suggestion list: default/tab/history rows, icons, title and URL, match highlight, keyboard-selected state, and click-to-accept over IPC.
- [x] 5.7 Extract the shared color/layout tokens used by both shell and omnibox into a small shared stylesheet if duplication would otherwise be required.

## 6. Address bar integration

- [x] 6.1 Add `draft`, `focused`, `typedPrefix`, `suggestions`, and `selectedIndex` state to `Shell.tsx`; sync the field from `nav.url` only while blurred.
- [x] 6.2 Debounce suggestion queries (~100ms), guard `isComposing`, and report the input rectangle through a `ResizeObserver`.
- [x] 6.3 Wire Up/Down selection, Enter accept, Tab inline accept, Escape close/revert/blur, and Shift+Delete history removal.
- [x] 6.4 Apply inline completion as `typed + suffix` with the suffix selected and keep the typed prefix separate from the displayed value.
- [x] 6.5 Make `submitAddress` handle the resolver result, show a visible error for blocked input, and honor `Alt+Enter`/`Cmd+Enter`.
- [x] 6.6 Select all on focus, show the elided URL on blur, and implement the focused/blurred navigation-update rules.
- [x] 6.7 Keep `Cmd+L` focus/select behavior and ensure shortcuts still work while the overlay is visible.

## 7. Preferences and settings

- [x] 7.1 Add `searchEngine` to `AppPreferences` with a Google default, load/save support, and fallback for unknown or non-https templates.
- [x] 7.2 Add a compact engine selector and a 清除浏览历史 action to the settings section, backed by IPC.
- [x] 7.3 Verify engine changes affect subsequent searches and persist across restarts.

## 8. Verification and documentation

- [x] 8.1 Run the unit suites for resolver, ranking, elision, inline completion, and history store.
- [x] 8.2 Extend the desktop checks to verify overlay bounds below the address field, overlay z-order above page content, first-click acceptance, and page interaction outside the overlay rectangle.
- [x] 8.3 Verify IME composition never submits or queries, and that `localhost:3000`/IP inputs use `http`.
- [x] 8.4 Run `pnpm test`, `pnpm lint`, `pnpm format:check`, `pnpm build`, and OpenSpec validation.
- [x] 8.5 Update `ARCHITECTURE.md`, `README.md`, and `packages/desktop/README.md` with the omnibox model and manual verification steps.
