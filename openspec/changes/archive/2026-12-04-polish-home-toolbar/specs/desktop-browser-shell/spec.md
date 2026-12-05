## ADDED Requirements

### Requirement: Home toolbar tools menu

The Home toolbar SHALL group find and zoom actions into a single tools menu instead of inline controls.

#### Scenario: Open the tools menu

- **WHEN** the user opens the Home toolbar tools menu
- **THEN** it SHALL list 页内查找, 缩小, 重置缩放 with the current zoom percentage, and 放大 in that order
- **AND** each item SHALL show its keyboard shortcut

#### Scenario: Open find from the tools menu

- **WHEN** the user chooses 页内查找
- **THEN** the find bar SHALL open with its input focused

#### Scenario: Change zoom from the tools menu

- **WHEN** the user chooses 缩小, 重置缩放, or 放大
- **THEN** the active page zoom SHALL change exactly as the corresponding keyboard shortcut does

## MODIFIED Requirements

### Requirement: Navigation identity and controls

The application SHALL keep the address bar in sync with the active page tab while Home is active, SHALL display `about:blank` whenever the active page tab has no committed web URL or is showing the built-in start page, SHALL resolve user submissions into a URL, a search query, or the built-in start page, and SHALL hide the address bar, omnibox suggestion overlay, and page-history controls while a non-Home section is active.

#### Scenario: Page navigates

- **WHEN** the active page view finishes a navigation to web content
- **THEN** the address bar SHALL show the committed URL
- **AND** the application UI SHALL show the page title when available

#### Scenario: Blank or start page identity

- **WHEN** the active page tab shows the built-in start page or has no committed web URL
- **THEN** the address bar SHALL show `about:blank`

#### Scenario: User submits a URL

- **WHEN** the user enters an address and confirms while a page tab is active
- **THEN** the active page tab SHALL navigate to that address

#### Scenario: User submits `about:blank`

- **WHEN** the user enters `about:blank` and confirms while Home is active
- **THEN** the target page tab SHALL open the built-in start page
- **AND** the application SHALL NOT report a blocked or unsupported address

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
