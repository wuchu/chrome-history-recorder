## MODIFIED Requirements

### Requirement: Single-window application shell

The desktop application SHALL launch one main browser window containing the trusted application UI and one active page content view, and MAY additionally create one chat sidecar window (or one docked chat view) for the Copilot surface. The chat host SHALL NOT be a second browser window and SHALL NOT host page content.

#### Scenario: Launch the application
- **WHEN** the application starts
- **THEN** it SHALL show one main browser window with the application UI and a content area
- **AND** the content area MAY show a start page or remain blank
- **AND** the chat sidecar or docked chat view SHALL be restored only according to the persisted chat state

#### Scenario: Application UI remains usable without a page
- **WHEN** no web page is loaded
- **THEN** the application UI SHALL remain interactive
- **AND** the user SHALL be able to open a URL or the media library
- **AND** the chat surface SHALL remain usable

#### Scenario: Chat host lifecycle
- **WHEN** the chat is opened for the first time in a session
- **THEN** the application SHALL create the chat window or docked chat view on demand
- **AND** closing the chat SHALL NOT close the main window
- **AND** closing the main window SHALL close the chat host

### Requirement: View composition

The application SHALL compose its main window from a trusted chrome view (full-width title band, left navigation rail, and Home toolbar), page content views, trusted section views, a trusted capture overlay view, and a trusted omnibox suggestion overlay view, and SHALL keep only one content view attached at a time. The Copilot surface SHALL be composed separately as a trusted chat window or a trusted docked chat `WebContentsView`, not as a column inside the chrome view.

#### Scenario: Create the standard views

- **WHEN** the browser window is created
- **THEN** the application SHALL create a trusted chrome view using the application UI partition
- **AND** the chrome view SHALL render the title band at the window's top edge and SHALL NOT host the Copilot chat
- **AND** it SHALL create at least one page content view using the shared web partition
- **AND** section views SHALL be created on demand the first time a navigation destination is opened, using the trusted app partition
- **AND** the capture overlay view SHALL be created on demand using the trusted application UI partition
- **AND** the omnibox suggestion overlay view SHALL be prepared before first use using the trusted application UI partition and reused for subsequent suggestions
- **AND** the chat host SHALL be created on demand using the trusted application UI partition

#### Scenario: Resize the window

- **WHEN** the window is resized, the navigation rail is collapsed or expanded, or a Chat/Capture panel is toggled
- **THEN** the application SHALL recompute the active content view, capture overlay, and omnibox suggestion overlay bounds from the current destination, rail state, panel state, and address-field rectangle
- **AND** when the chat is floating, the content view SHALL NOT reserve chat width
- **AND** when the chat is docked, the content view SHALL reserve 400px on the right

#### Scenario: Switch between page tabs and sections

- **WHEN** the user activates a page tab while Home is active, or selects a non-Home destination in the rail
- **THEN** the application SHALL detach the previous content view and attach the requested view
- **AND** the detached view SHALL retain its state
- **AND** an open capture overlay SHALL remain above the newly attached content view and SHALL be shown only while Home is active
- **AND** the omnibox suggestion overlay SHALL be hidden while a non-Home destination is active

### Requirement: Collapsible side panels

The application SHALL provide a global Chat surface whose visibility is controlled by a Chat toggle rendered at the trailing edge of the title band, and a right Capture panel that exists only within Home and is controlled from Home's toolbar. The Chat surface SHALL float as a sidecar window in windowed mode, except when it is docked because the window is fullscreen or there is insufficient space to its right. In floating mode the Chat surface SHALL NOT resize the content view. In docked mode the Chat surface SHALL occupy a 400px right column and SHALL resize the content view by 400px. The Capture panel SHALL start below the Home toolbar, SHALL be 320 pixels wide, SHALL resize the Home content view by the same width, and SHALL sit immediately left of the docked Chat column when docked or extend to the window's right edge when the Chat surface is floating. The Chat, Capture, and rail state SHALL persist across restarts.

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

#### Scenario: Persist panel and rail state

- **WHEN** the application restarts
- **THEN** the last open/closed state of the Chat surface, the Capture panel, and the rail collapsed state SHALL be restored
