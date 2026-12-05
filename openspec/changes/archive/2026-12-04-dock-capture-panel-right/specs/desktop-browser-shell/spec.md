## RENAMED Requirements

- FROM: `### Requirement: Collapsible side and bottom panels`
- TO: `### Requirement: Collapsible side panels`

## MODIFIED Requirements

### Requirement: Collapsible side panels

The application SHALL provide a global right Chat panel whose visibility is controlled by a Chat toggle rendered at the trailing edge of the title band, and a right Capture panel that exists only within Home and is controlled from Home's toolbar. The Chat panel SHALL start below the title band and SHALL resize the content view. The Capture panel SHALL start below the Home toolbar, SHALL be 320 pixels wide, SHALL resize the Home content view by the same width, and SHALL sit immediately left of the Chat panel. The Chat, Capture, and rail state SHALL persist across restarts.

#### Scenario: Default layout

- **WHEN** the application starts
- **THEN** the right Chat panel SHALL be open
- **AND** the right Capture panel SHALL be collapsed

#### Scenario: Toggle the Chat panel

- **WHEN** the user activates the Chat toggle in the title band while any destination is active
- **THEN** the right panel SHALL collapse or expand
- **AND** the content region of the active destination SHALL expand/contract without overlapping the panel

#### Scenario: Toggle the Capture panel

- **WHEN** the user activates the Capture toggle in Home
- **THEN** the right Capture panel SHALL collapse or expand
- **AND** the Home content view SHALL contract/expand by the panel width
- **AND** the expanded panel SHALL remain anchored to the right edge of the Home content area
- **AND** the expanded panel SHALL NOT overlap the right Chat panel
- **AND** the Capture toggle SHALL NOT be shown while a non-Home destination is active

#### Scenario: Capture panel sits between the page and Chat

- **WHEN** the Chat panel and the Capture panel are both open in Home
- **THEN** the Capture panel SHALL occupy the rightmost 320 pixels of the content region
- **AND** the Chat column SHALL remain immediately to its right
- **AND** neither panel SHALL overlap the page view

#### Scenario: Capture panel fills the remaining edge when Chat is closed

- **WHEN** the Chat panel is closed and the Capture panel is open in Home
- **THEN** the Capture panel SHALL extend from the Home content top to the window's right edge

#### Scenario: Capture panel stays above content and below modals

- **WHEN** the capture panel is open and the active page tab changes or a permission/confirm modal is raised
- **THEN** the panel SHALL remain above the active page view during normal browsing
- **AND** the panel SHALL render below a permission/confirm modal while the modal is visible

#### Scenario: Persist panel and rail state

- **WHEN** the application restarts
- **THEN** the last open/closed state of the Chat panel, the Capture panel, and the rail collapsed state SHALL be restored
