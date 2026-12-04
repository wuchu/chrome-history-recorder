## Why

The Home address bar is the desktop app's primary navigation surface, but it only accepts strings that parse as URLs. Typing a search phrase either silently fails or navigates to a nonsense host, `localhost:3000` is forced to `https`, and there is no autocomplete, browsing history, or URL editing behavior. Chrome users expect typing a phrase to search, typing a partial address to autocomplete from history and open tabs, and a familiar keyboard-driven suggestion list. This change makes the address bar an omnibox.

## What Changes

- Add an **input resolver** used only for address-bar submissions: classify input as URL or search, default to Google, accept `localhost`/IP with `http`, support `Cmd/Ctrl+Enter` to force a `.com` URL and `Alt+Enter` to open the result in a new tab, and ignore Enter during IME composition. The strict navigation guard used by security and agent tools is unchanged.
- Add a **suggestion overlay**: a small trusted `WebContentsView` placed directly below the address field and above page content, following the existing capture-overlay pattern. It owns only its rectangle, so the page view is never resized and the chrome view is never raised or made transparent.
- Add **suggestions from open page tabs and persisted browsing history**, with ranking, URL/title matching, deduplication, a default action row ("搜索 Google: …" / "打开 …"), icons, and highlighted matches.
- Add **keyboard and mouse interaction**: Up/Down selection, Enter accept, Escape dismiss, Tab accept inline completion, Shift+Delete remove a history entry, hover/click, and close-on-blur coordination between the address input and the overlay.
- Add **inline completion** in the address field for the best URL/history candidate, with the completed suffix selected.
- Add **URL display and editing polish**: full URL while focused, elided URL while blurred, select-all on focus, Escape reverts then blurs.
- Add **persistent local browsing history** in a dedicated SQLite database under `userData`: record committed main-frame navigations of user page tabs, update titles, count address-bar submissions, prune to a bounded size, and expose delete-one and clear-all actions.
- Add a **search engine preference** (default Google) persisted in app preferences, with the search URL template validated to http(s).
- Update the desktop shell specification: the omnibox overlay joins view composition, and address-bar submission resolves to a URL or a search instead of only URLs.

## Capabilities

### New Capabilities

- `desktop-omnibox`: Chrome-like address-bar behavior: input classification and search fallback, open-tab and history suggestions, ranking and inline completion, keyboard/mouse interaction, the suggestion overlay view, URL display elision, and local history persistence/cleanup.

### Modified Capabilities

- `desktop-browser-shell`: View composition gains a trusted omnibox overlay view; navigation identity and controls accept user input that resolves to either a URL or a search, while the address bar stays in sync with the active page tab.

## Impact

- **Main process**: new `browser/omnibox.ts` (classification, ranking, URL elision) and `browser/history-store.ts` (SQLite), omnibox overlay view lifecycle and z-order in `main.ts`, new IPC handlers, history recording hooks on navigation/title events, and a `searchEngine` app preference.
- **IPC/preload**: new typed channels and bridge methods for querying suggestions, accepting/dismissing a suggestion, reporting the address-field rectangle, and clearing/deleting history; conformance tests updated.
- **UI package**: new `omnibox` Vite entry (`pages/omnibox.html`, `src/omnibox/`), address-bar state/IME/keyboard handling in the shell, suggestion rendering and styles, and Vite config registration.
- **Storage**: new `omnibox-history.db` under the Electron `userData` directory; no change to the media VFS or agent databases.
- **Tests/verification**: pure unit tests for classification, ranking, elision, and history-store behavior; renderer/preload conformance; an Electron check for overlay bounds/z-order and suggestion acceptance.
- **Unchanged**: strict navigation security, agent browser tools, capture/media pipeline, media VFS, packaging layout, and extension surfaces.
