## MODIFIED Requirements

### Requirement: View composition

The application SHALL compose its window from a trusted chrome view (full-width title band, left navigation rail, Home toolbar, and global chat column), page content views, trusted section views, and a trusted capture overlay view, and SHALL keep only one content view attached at a time.

#### Scenario: Create the standard views
- **WHEN** the browser window is created
- **THEN** the application SHALL create a trusted chrome view using the application UI partition
- **AND** the chrome view SHALL render the title band at the window's top edge
- **AND** it SHALL create at least one page content view using the shared web partition
- **AND** section views SHALL be created on demand the first time a navigation destination is opened, using the trusted app partition
- **AND** the capture overlay view SHALL be created on demand using the trusted application UI partition

#### Scenario: Resize the window
- **WHEN** the window is resized, the navigation rail is collapsed or expanded, or a Chat/Capture panel is toggled
- **THEN** the application SHALL recompute the active content view and capture overlay bounds from the current destination, rail state, and panel state

#### Scenario: Switch between page tabs and sections
- **WHEN** the user activates a page tab while Home is active, or selects a non-Home destination in the rail
- **THEN** the application SHALL detach the previous content view and attach the requested view
- **AND** the detached view SHALL retain its state
- **AND** an open capture overlay SHALL remain above the newly attached content view and SHALL be shown only while Home is active

### Requirement: Collapsible side and bottom panels

The application SHALL provide a global right Chat panel whose visibility is controlled by a Chat toggle rendered at the trailing edge of the title band, and a bottom Capture panel that exists only within Home and is controlled from Home's toolbar. The Chat panel SHALL start below the title band and SHALL resize the content view, the Capture panel SHALL overlay the Home content view without resizing it, and the Chat and rail state SHALL persist across restarts.

#### Scenario: Default layout
- **WHEN** the application starts
- **THEN** the right Chat panel SHALL be open
- **AND** the bottom Capture panel SHALL be collapsed

#### Scenario: Toggle the Chat panel
- **WHEN** the user activates the Chat toggle in the title band while any destination is active
- **THEN** the right panel SHALL collapse or expand
- **AND** the content region of the active destination SHALL expand/contract without overlapping the panel

#### Scenario: Toggle the Capture panel
- **WHEN** the user activates the Capture toggle in Home
- **THEN** the bottom panel SHALL collapse or expand
- **AND** the Home content view bounds SHALL NOT change
- **AND** the expanded panel SHALL render above the active page view, anchored to the bottom of the content area
- **AND** the expanded panel SHALL NOT overlap the right Chat panel
- **AND** the Capture toggle SHALL NOT be shown while a non-Home destination is active

#### Scenario: Capture panel stays above content and below modals
- **WHEN** the capture panel is open and the active page tab changes or a permission/confirm modal is raised
- **THEN** the panel SHALL remain above the active page view during normal browsing
- **AND** the panel SHALL render below a permission/confirm modal while the modal is visible

#### Scenario: Persist panel and rail state
- **WHEN** the application restarts
- **THEN** the last open/closed state of the Chat panel and the rail collapsed state SHALL be restored
