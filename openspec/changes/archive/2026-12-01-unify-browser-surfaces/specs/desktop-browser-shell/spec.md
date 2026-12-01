## MODIFIED Requirements

### Requirement: View composition

The application SHALL compose its window from a trusted chrome view, page content views, and trusted app-tab views, and SHALL keep only one content view attached at a time.

#### Scenario: Create the standard views

- **WHEN** the browser window is created
- **THEN** the application SHALL create a trusted chrome view using the application UI partition
- **AND** it SHALL create at least one page content view using the shared web partition
- **AND** app tabs SHALL be created only when opened, using the trusted app partition

#### Scenario: Resize the window

- **WHEN** the window is resized or a side/bottom panel is toggled
- **THEN** the application SHALL recompute the content view bounds from the current panel state

#### Scenario: Switch between page and app tabs

- **WHEN** the user activates a page tab or an app tab
- **THEN** the application SHALL detach the previous content view and attach the requested view
- **AND** the detached view SHALL retain its state

### Requirement: Navigation identity and controls

The application SHALL keep the address bar in sync with the active page tab, SHALL show a read-only app label for app tabs, and SHALL support navigation, back, forward, reload, and stop for page tabs.

#### Scenario: Page navigates

- **WHEN** the active page view finishes a navigation
- **THEN** the address bar SHALL show the committed URL
- **AND** the application UI SHALL show the page title when available

#### Scenario: User submits a URL

- **WHEN** the user enters an address and confirms while a page tab is active
- **THEN** the active page tab SHALL navigate to that address

#### Scenario: App tab is active

- **WHEN** the active tab is an app tab
- **THEN** the address bar SHALL show the app label or be read-only
- **AND** page-history controls SHALL be disabled
- **AND** submitting a URL SHALL open a new page tab

### Requirement: Untrusted content isolation

Page views SHALL render untrusted sites without Node.js, preload scripts, or direct IPC access. Trusted app-tab views MAY use an app-approved preload and SHALL be restricted to application-owned routes.

#### Scenario: Create a page content view

- **WHEN** the application creates a page content view
- **THEN** the view SHALL run with sandboxing and context isolation enabled
- **AND** it SHALL NOT have Node.js integration, a preload script, or the webview tag enabled

#### Scenario: Create an app tab view

- **WHEN** the application creates an app tab
- **THEN** it SHALL use the trusted app partition and app-approved preload
- **AND** it SHALL NOT navigate to arbitrary web URLs

#### Scenario: Site attempts privileged access

- **WHEN** a site in a page view attempts to access Node.js or the application IPC bridge
- **THEN** the access SHALL fail

### Requirement: View lifecycle and shortcuts

The application SHALL support detaching and reattaching page and app views without losing state, SHALL destroy views explicitly when closed, and SHALL keep application shortcuts available while a content view has focus.

#### Scenario: AI-owned page tab runs in the background

- **WHEN** the copilot controls a page tab that is not active
- **THEN** that tab's content view SHALL remain alive while detached
- **AND** the user SHALL be able to activate it later without reloading the page

#### Scenario: App tab remains alive

- **WHEN** the user switches away from an app tab
- **THEN** the app tab view SHALL remain alive while detached
- **AND** reopening the route SHALL focus the existing view

#### Scenario: Close a view

- **WHEN** a page or app tab is closed
- **THEN** the application SHALL destroy its webContents
- **AND** the last user page tab SHALL remain protected

#### Scenario: Page has keyboard focus

- **WHEN** a content view has keyboard focus and the user presses an application shortcut
- **THEN** the application SHALL handle the shortcut before the page consumes it

## ADDED Requirements

### Requirement: Collapsible side and bottom panels

The application SHALL provide a right Chat panel and a bottom Capture panel whose visibility is controlled by a global top-right toggle group. The layout SHALL resize the content view for the current panel state, and the panel state SHALL persist across restarts.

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
- **AND** the content view bounds SHALL update

#### Scenario: Persist panel state
- **WHEN** the application restarts
- **THEN** the last open/closed state of both panels SHALL be restored
