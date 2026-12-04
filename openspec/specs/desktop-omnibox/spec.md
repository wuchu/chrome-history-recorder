# desktop-omnibox Specification

## Purpose

Provide Chrome-like address-bar behavior in the desktop Home toolbar: classify user input as a
URL or a search query, suggest from open page tabs and local browsing history, autocomplete
inline, support keyboard and mouse interaction, render suggestions in a dedicated trusted
overlay view, and persist browsing history locally on the device.

## Requirements

### Requirement: Omnibox input resolution

The application SHALL resolve address-bar submissions into either a URL or a search query. The default search engine SHALL be Google. The strict navigation allowlist used by security checks and agent tools SHALL remain unchanged.

#### Scenario: Search phrase

- **WHEN** the user enters a phrase containing whitespace, such as `天气 北京`
- **THEN** the application SHALL navigate to the configured engine's search results for that phrase
- **AND** the query SHALL be URL-encoded

#### Scenario: Explicit URL

- **WHEN** the user enters a value with an `http://` or `https://` scheme
- **THEN** the application SHALL navigate to that URL

#### Scenario: Bare hostname

- **WHEN** the user enters a value containing a dot and a plausible hostname, such as `example.com/path`
- **THEN** the application SHALL navigate to it using `https`

#### Scenario: Localhost and IP addresses

- **WHEN** the user enters `localhost:3000`, an IPv4 address, or an IPv6 literal, optionally with a port or path
- **THEN** the application SHALL navigate to it using `http`
- **AND** it SHALL NOT force `https`

#### Scenario: Blocked scheme

- **WHEN** the user enters a `javascript:`, `data:`, `file:`, or `vbscript:` value
- **THEN** the application SHALL reject it as an unsupported address
- **AND** it SHALL show a user-visible error
- **AND** it SHALL NOT load the value

#### Scenario: IME composition

- **WHEN** the user presses Enter to confirm an input-method composition
- **THEN** the application SHALL keep the composed text in the field
- **AND** it SHALL NOT navigate, search, or query suggestions

#### Scenario: Force a URL

- **WHEN** the user submits a value with `Cmd+Enter` or `Ctrl+Enter`
- **THEN** the application SHALL treat the value as a URL
- **AND** it SHALL append `.com` when the host has no dot

#### Scenario: Open in a new tab

- **WHEN** the user submits a URL or search with `Alt+Enter`
- **THEN** the application SHALL open the result in a new page tab

### Requirement: Suggestion overlay view

The application SHALL render address-bar suggestions in a dedicated trusted overlay view positioned directly below the address field and above page content. The overlay SHALL affect only its own rectangle: the page content view SHALL NOT be resized, repositioned, or hidden, and the chrome view SHALL NOT be raised or made transparent.

#### Scenario: Show suggestions

- **WHEN** the address field is focused and suggestions are available
- **THEN** the application SHALL show the omnibox overlay below the field
- **AND** the overlay SHALL paint above the page content view
- **AND** the page content SHALL remain at its current bounds

#### Scenario: Page interaction outside the overlay

- **WHEN** the overlay is visible and the user interacts with page content outside the overlay rectangle
- **THEN** the page content SHALL receive the interaction normally

#### Scenario: Reposition

- **WHEN** the window is resized, the navigation rail is toggled, or the Chat panel is toggled while the overlay is visible
- **THEN** the application SHALL recompute the overlay bounds from the address field's current rectangle
- **AND** the overlay SHALL remain aligned below the field

#### Scenario: Stacking with the capture panel

- **WHEN** the capture overlay and the omnibox overlay are both visible
- **THEN** the omnibox overlay SHALL remain above the capture overlay

#### Scenario: Hide suggestions

- **WHEN** the address field loses focus, the user presses Escape, the user selects a suggestion, navigation starts, the active tab or section changes, the window loses focus, or no suggestions remain
- **THEN** the application SHALL hide the omnibox overlay

#### Scenario: Overlay load failure

- **WHEN** the omnibox overlay cannot be loaded
- **THEN** the application SHALL log the failure and hide the overlay
- **AND** address-bar navigation and search SHALL continue to work

### Requirement: Suggestions from open tabs and history

The application SHALL build suggestions from open page tabs and persisted browsing history, ranked by match quality, visit frequency, typed count, and recency.

#### Scenario: Default action row

- **WHEN** the query resolves to a search
- **THEN** the first row SHALL offer `搜索 Google: <query>`
- **AND** when the query resolves to a URL, the first row SHALL offer `打开 <host>`
- **AND** with an empty query no default action row SHALL be shown

#### Scenario: Open tab suggestion

- **WHEN** an open page tab's title or URL matches the query
- **THEN** the overlay SHALL show a tab suggestion
- **AND** accepting it SHALL activate the existing tab instead of navigating

#### Scenario: History suggestion

- **WHEN** a stored history entry's title, host, or URL matches the query
- **THEN** the overlay SHALL show a history suggestion with its title and URL

#### Scenario: Deduplication and limit

- **WHEN** the same URL appears as both an open tab and a history entry
- **THEN** the application SHALL show one row and prefer the tab suggestion
- **AND** the overlay SHALL show at most eight rows

#### Scenario: Empty query

- **WHEN** the address field is focused with an empty query
- **THEN** the overlay SHALL show up to three open page tabs and five recent history entries

#### Scenario: No matches

- **WHEN** no tab or history entry matches a non-empty query
- **THEN** the overlay SHALL show only the default action row

### Requirement: Suggestion keyboard and mouse interaction

The application SHALL support Chrome-like suggestion interaction while the address field keeps keyboard focus and input-method ownership.

#### Scenario: Keyboard selection

- **WHEN** the overlay is visible and the user presses Down or Up
- **THEN** the selection SHALL move through the visible rows
- **AND** the overlay SHALL highlight the selected row

#### Scenario: Accept with Enter

- **WHEN** a row is selected and the user presses Enter
- **THEN** the application SHALL perform that row's action
- **AND** it SHALL hide the overlay before navigation state is published

#### Scenario: Accept inline completion with Tab

- **WHEN** an inline completion is available and the user presses Tab
- **THEN** the address field SHALL contain the completed value with the suffix selected
- **AND** the overlay SHALL update for the completed value

#### Scenario: Dismiss with Escape

- **WHEN** the overlay is visible and the user presses Escape
- **THEN** the application SHALL hide the overlay without navigating

#### Scenario: Mouse acceptance

- **WHEN** the user clicks a suggestion row
- **THEN** the application SHALL accept that row on the first click
- **AND** it SHALL hide the overlay

#### Scenario: Delete a history entry

- **WHEN** a history row is selected and the user presses Shift+Delete
- **THEN** the application SHALL remove that URL from history
- **AND** it SHALL refresh the suggestion list

#### Scenario: Blur coordination

- **WHEN** clicking a suggestion causes the address field to lose focus
- **THEN** the application SHALL delay closing long enough for the click to be accepted

### Requirement: Inline completion

The application SHALL inline-complete the address field from the highest-ranked URL or history suggestion when the typed text is a prefix of that suggestion's user-friendly URL form.

#### Scenario: Complete a URL

- **WHEN** the user types a prefix of a URL suggestion's user-friendly form
- **THEN** the field SHALL show the completed URL
- **AND** the completed suffix SHALL be selected so typing replaces it

#### Scenario: Do not complete searches

- **WHEN** the highest-ranked suggestion is a search action or a search query
- **THEN** the application SHALL NOT inline-complete the field

#### Scenario: Typing replaces completion

- **WHEN** an inline completion is selected and the user types another character
- **THEN** only the typed prefix SHALL be used for the next suggestion query

### Requirement: Address field display and editing

The application SHALL show the full committed URL while the address field is focused and a compact URL while it is blurred.

#### Scenario: Focus

- **WHEN** the address field receives focus
- **THEN** it SHALL show the full current URL
- **AND** it SHALL select the entire value

#### Scenario: Blur

- **WHEN** the address field loses focus
- **THEN** it SHALL show the URL without its scheme, leading `www.`, and trailing slash

#### Scenario: Navigation while blurred

- **WHEN** the active page navigates while the address field is not focused
- **THEN** the field SHALL update to the new elided URL

#### Scenario: Navigation while focused

- **WHEN** the active page navigates while the address field is focused
- **THEN** the application SHALL NOT overwrite the user's draft

#### Scenario: Escape behavior

- **WHEN** the user presses Escape while focused with an edited draft
- **THEN** the field SHALL restore the full current URL and select it
- **AND** pressing Escape again SHALL blur the field

### Requirement: Browsing history persistence

The application SHALL persist browsing history locally in a dedicated SQLite database under the Electron `userData` directory. History SHALL remain on the device and SHALL NOT include page content.

#### Scenario: Record a navigation

- **WHEN** a user-owned page tab commits a main-frame `http(s)` navigation
- **THEN** the application SHALL record its URL, title when available, visit count, and last-visit time

#### Scenario: Update a title

- **WHEN** a recorded page publishes a new title
- **THEN** the application SHALL update the stored title for that URL

#### Scenario: Typed count

- **WHEN** the user directly submits a URL through the address bar
- **THEN** the application SHALL increment that URL's typed count
- **AND** accepting a history or tab suggestion SHALL NOT increment it

#### Scenario: Exclusions

- **WHEN** an internal UI page, a dev UI origin, a non-http(s) scheme, a failed-load error page, or an agent-owned tab navigates
- **THEN** the application SHALL NOT record it in browsing history

#### Scenario: Bounded storage

- **WHEN** the history exceeds 5000 stored URLs
- **THEN** the application SHALL prune the least recently visited entries

#### Scenario: Delete and clear

- **WHEN** the user removes a history suggestion with Shift+Delete
- **THEN** that URL SHALL be deleted from the database
- **AND** when the user activates 清除浏览历史, all entries SHALL be deleted

#### Scenario: Storage failure

- **WHEN** the history database cannot be opened or written
- **THEN** the application SHALL log the failure
- **AND** address-bar navigation, search, and open-tab suggestions SHALL continue to work

### Requirement: Search engine preference

The application SHALL persist a search engine preference with Google as the default and SHALL use only validated `https` search templates.

#### Scenario: Default engine

- **WHEN** the application starts on a fresh or existing profile without a stored engine
- **THEN** the search engine SHALL be Google

#### Scenario: Change engine

- **WHEN** the user selects a different engine in the settings section
- **THEN** subsequent search submissions SHALL use that engine
- **AND** the choice SHALL persist across restarts

#### Scenario: Invalid stored engine

- **WHEN** the stored engine value is unknown or its template is not `https`
- **THEN** the application SHALL fall back to Google
