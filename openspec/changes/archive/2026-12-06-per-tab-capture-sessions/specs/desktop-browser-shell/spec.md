## ADDED Requirements

### Requirement: Per-tab capture indicators

The shell SHALL indicate capture activity per tab and across destinations.

#### Scenario: Tab strip indicator

- **WHEN** a page tab has an active capture session
- **THEN** that tab's entry in the Home tab strip SHALL show a capture indicator
- **AND** tabs without an active session SHALL NOT show it

#### Scenario: Global background-capture badge

- **WHEN** one or more tabs are capturing and the active destination is not Home
- **THEN** the navigation rail's Home destination SHALL show a badge with the number of capturing tabs

#### Scenario: Badge activation

- **WHEN** the user activates the background-capture badge
- **THEN** the application SHALL switch to Home
- **AND** the Capture panel SHALL open
- **AND** no capture session SHALL be stopped

#### Scenario: Badge disappears at zero

- **WHEN** the last capturing tab stops or closes
- **THEN** the rail badge SHALL disappear

## MODIFIED Requirements

### Requirement: Collapsible side panels

The application SHALL provide a global Chat surface whose visibility is controlled by a Chat toggle rendered at the trailing edge of the title band, and a right Capture panel that exists only within Home and is controlled from Home's toolbar. The Capture panel SHALL be a single global dock whose content is the active page tab's capture state; it SHALL re-target when the active page tab changes. The Chat surface SHALL float as a sidecar window in windowed mode, except when it is docked because the window is fullscreen or there is insufficient space to its right. In floating mode the Chat surface SHALL NOT resize the content view. In docked mode the Chat surface SHALL occupy a 400px right column and SHALL resize the content view by 400px. The Capture panel SHALL start below the Home toolbar, SHALL be 320 pixels wide, SHALL resize the Home content view by the same width, and SHALL sit immediately left of the docked Chat column when docked or extend to the window's right edge when the Chat surface is floating. The Chat, Capture, and rail state SHALL persist across restarts.

#### Scenario: Default layout

- **WHEN** the application starts
- **THEN** the Chat surface SHALL be open
- **AND** the right Capture panel SHALL be collapsed

#### Scenario: Toggle the Chat surface while floating

- **WHEN** the user activates the Chat toggle in the title band while the chat floats
- **THEN** the sidecar window SHALL open or close
- **AND** the content region of the active destination SHALL NOT change width

#### Scenario: Toggle the Chat surface while docked

- **WHEN** the user activates the Chat toggle in the title band while the chat is docked
- **THEN** the docked column SHALL collapse or expand
- **AND** the content region of the active destination SHALL expand or contract by 400px

#### Scenario: Toggle the Capture panel

- **WHEN** the user activates the Capture toggle in Home
- **THEN** the right Capture panel SHALL collapse or expand
- **AND** the Home content view SHALL contract/expand by the panel width
- **AND** the expanded panel SHALL remain anchored to the right edge of the Home content area
- **AND** the Capture toggle SHALL NOT be shown while a non-Home destination is active

#### Scenario: Capture panel sits between the page and a docked Chat

- **WHEN** the Chat is docked and the Capture panel is open in Home
- **THEN** the Capture panel SHALL occupy the rightmost 320 pixels of the content region
- **AND** the Chat column SHALL remain immediately to its right
- **AND** neither panel SHALL overlap the page view

#### Scenario: Capture panel fills the edge when the Chat is floating or closed

- **WHEN** the Chat is floating or closed and the Capture panel is open in Home
- **THEN** the Capture panel SHALL extend from the Home content top to the window's right edge

#### Scenario: Capture panel stays above content and below modals

- **WHEN** the capture panel is open and the active page tab changes or a permission/confirm modal is raised
- **THEN** the panel SHALL remain above the active page view during normal browsing
- **AND** the panel SHALL render below a permission/confirm modal while the modal is visible

#### Scenario: Active tab change re-targets the panel

- **WHEN** the active page tab changes while the Capture panel is open
- **THEN** the panel SHALL render the newly active tab's capture state, candidates, and summary
- **AND** it SHALL NOT render the previous tab's counters, events, or candidates
- **AND** every tab's session SHALL continue independently

#### Scenario: Persist panel and rail state

- **WHEN** the application restarts
- **THEN** the last open/closed state of the Chat surface, the Capture panel, and the rail collapsed state SHALL be restored

### Requirement: Capture activity indicator

The Home Capture toggle SHALL render as a red status dot instead of an icon. The dot SHALL blink while the active page tab has an active capture session and SHALL remain static otherwise, including when only other tabs are capturing. Clicking the dot SHALL continue to toggle the Capture panel exactly as the previous Capture toggle did.

#### Scenario: The active tab is being captured

- **WHEN** a capture session is active for the active page tab
- **THEN** the dot SHALL show a repeating blink animation
- **AND** the control title SHALL indicate that capture is active

#### Scenario: Capture is idle or stopped

- **WHEN** no capture session is active for the active page tab, or its session has stopped
- **THEN** the dot SHALL render as a static red dot

#### Scenario: Capture belongs to another tab

- **WHEN** capture sessions are active only on other tabs
- **THEN** the dot SHALL render as a static red dot
- **AND** the tab strip and rail badge SHALL identify the capturing tabs

#### Scenario: Toggle the Capture panel from the dot

- **WHEN** the user clicks the dot
- **THEN** the Capture panel SHALL collapse or expand exactly as the previous Capture toggle did
- **AND** the dot's capture-state indication SHALL NOT change because of the click

#### Scenario: Chrome surface reload while capturing

- **WHEN** the chrome surface reloads while a capture session is active for the active tab
- **THEN** the dot SHALL show the blinking state again once the surface is ready

#### Scenario: Reduced motion

- **WHEN** the user prefers reduced motion
- **THEN** the dot SHALL NOT blink
- **AND** it SHALL still distinguish the active-capture state from the idle state
