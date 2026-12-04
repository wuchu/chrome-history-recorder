## MODIFIED Requirements

### Requirement: View composition

The application SHALL compose its window from a trusted chrome view (full-width title band, left navigation rail, Home toolbar, and global chat column), page content views, trusted section views, a trusted capture overlay view, and a trusted omnibox suggestion overlay view, and SHALL keep only one content view attached at a time.

#### Scenario: Create the standard views

- **WHEN** the browser window is created
- **THEN** the application SHALL create a trusted chrome view using the application UI partition
- **AND** the chrome view SHALL render the title band at the window's top edge
- **AND** it SHALL create at least one page content view using the shared web partition
- **AND** section views SHALL be created on demand the first time a navigation destination is opened, using the trusted app partition
- **AND** the capture overlay view SHALL be created on demand using the trusted application UI partition
- **AND** the omnibox suggestion overlay view SHALL be prepared before first use using the trusted application UI partition and reused for subsequent suggestions

#### Scenario: Resize the window

- **WHEN** the window is resized, the navigation rail is collapsed or expanded, or a Chat/Capture panel is toggled
- **THEN** the application SHALL recompute the active content view, capture overlay, and omnibox suggestion overlay bounds from the current destination, rail state, panel state, and address-field rectangle

#### Scenario: Switch between page tabs and sections

- **WHEN** the user activates a page tab while Home is active, or selects a non-Home destination in the rail
- **THEN** the application SHALL detach the previous content view and attach the requested view
- **AND** the detached view SHALL retain its state
- **AND** an open capture overlay SHALL remain above the newly attached content view and SHALL be shown only while Home is active
- **AND** the omnibox suggestion overlay SHALL be hidden while a non-Home destination is active

### Requirement: Navigation identity and controls

The application SHALL keep the address bar in sync with the active page tab while Home is active, SHALL resolve user submissions into either a URL or a search query, and SHALL hide the address bar, omnibox suggestion overlay, and page-history controls while a non-Home section is active.

#### Scenario: Page navigates

- **WHEN** the active page view finishes a navigation
- **THEN** the address bar SHALL show the committed URL
- **AND** the application UI SHALL show the page title when available

#### Scenario: User submits a URL

- **WHEN** the user enters an address and confirms while a page tab is active
- **THEN** the active page tab SHALL navigate to that address

#### Scenario: User submits a search phrase

- **WHEN** the user enters a value that does not resolve to a URL and confirms while a page tab is active
- **THEN** the active page tab SHALL navigate to the configured search engine's results for that value

#### Scenario: Suggestion overlay on Home

- **WHEN** the address field is focused on Home and suggestions are available
- **THEN** the omnibox suggestion overlay SHALL appear below the address field
- **AND** the page content view bounds SHALL remain unchanged

#### Scenario: A non-Home section is active

- **WHEN** the active destination is 媒体库 or 设置
- **THEN** the address bar, omnibox suggestion overlay, page-tab strip, and back/forward/reload/stop controls SHALL NOT be shown
- **AND** the section surface SHALL own its own internal controls
