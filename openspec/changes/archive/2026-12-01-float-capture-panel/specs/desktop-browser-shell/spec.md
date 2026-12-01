## MODIFIED Requirements

### Requirement: View composition

The application SHALL compose its window from a trusted chrome view, page content views, trusted app-tab views, and a trusted capture overlay view, and SHALL keep only one content view attached at a time.

#### Scenario: Create the standard views

- **WHEN** the browser window is created
- **THEN** the application SHALL create a trusted chrome view using the application UI partition
- **AND** it SHALL create at least one page content view using the shared web partition
- **AND** app tabs SHALL be created only when opened, using the trusted app partition
- **AND** the capture overlay view SHALL be created on demand using the trusted application UI partition

#### Scenario: Resize the window

- **WHEN** the window is resized or a side/bottom panel is toggled
- **THEN** the application SHALL recompute the content view and capture overlay bounds from the current panel state

#### Scenario: Switch between page and app tabs

- **WHEN** the user activates a page tab or an app tab
- **THEN** the application SHALL detach the previous content view and attach the requested view
- **AND** the detached view SHALL retain its state
- **AND** an open capture overlay SHALL remain above the newly attached content view

### Requirement: Collapsible side and bottom panels

The application SHALL provide a right Chat panel and a bottom Capture panel whose visibility is controlled by a global top-right toggle group. The Chat panel SHALL resize the content view, the Capture panel SHALL overlay the content view without resizing it, and the panel state SHALL persist across restarts.

#### Scenario: Default layout
- **WHEN** the application starts
- **THEN** the right Chat panel SHALL be open
- **AND** the bottom Capture panel SHALL be collapsed

#### Scenario: Toggle the Chat panel
- **WHEN** the user activates the Chat toggle in the global top-right control group
- **THEN** the right panel SHALL collapse or expand
- **AND** the content view SHALL expand/contract without overlapping the panel

#### Scenario: Toggle the Capture panel
- **WHEN** the user activates the Capture toggle in the global top-right control group
- **THEN** the bottom panel SHALL collapse or expand
- **AND** the content view bounds SHALL NOT change
- **AND** the expanded panel SHALL render above the active content view, anchored to the bottom of the content area
- **AND** the expanded panel SHALL NOT overlap the right Chat panel or reduce its height
- **AND** the expanded panel's right edge SHALL align with the content area's right edge

#### Scenario: Capture panel stays above content and below modals
- **WHEN** the capture panel is open and the active tab changes or a permission/confirm modal is raised
- **THEN** the panel SHALL remain above the active content view during normal browsing
- **AND** the panel SHALL render below a permission/confirm modal while the modal is visible

#### Scenario: Persist panel state
- **WHEN** the application restarts
- **THEN** the last open/closed state of both panels SHALL be restored
