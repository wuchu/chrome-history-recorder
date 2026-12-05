## MODIFIED Requirements

### Requirement: Home owns the browser

The 首页 destination SHALL be the only destination that hosts the browser — the page-tab strip, address bar, active page view, and right-side capture panel. Browser tabs SHALL exist only to browse external web pages.

#### Scenario: Browser chrome only on Home
- **WHEN** a non-Home destination (媒体库, 标签, 任务, or 设置) is active
- **THEN** the page-tab strip, address bar, and right-side capture panel SHALL be hidden

#### Scenario: Return to Home preserves tabs
- **WHEN** the user returns to 首页
- **THEN** the previously open page tabs and the active page SHALL be preserved without reloading

#### Scenario: Page tabs are external browsing only
- **WHEN** the browser creates a tab
- **THEN** it SHALL be a page tab
- **AND** trusted application surfaces SHALL NOT appear in the browser tab strip

#### Scenario: Opening a page from another destination
- **WHEN** a URL or page tab is opened while a non-Home destination is active
- **THEN** the application SHALL activate 首页
- **AND** the requested page SHALL be shown as a page tab in Home

#### Scenario: Returning to Home restores the capture dock
- **WHEN** the Capture panel was open before the user left 首页
- **THEN** returning to 首页 SHALL show the right-side capture panel in its previous open state
- **AND** the Home content view SHALL be narrowed by the panel width
