## ADDED Requirements

### Requirement: Single-window application shell

The desktop application SHALL launch one browser window containing the trusted application UI and one active web content view.

#### Scenario: Launch the application
- **WHEN** the application starts
- **THEN** it SHALL show one browser window with the application UI and a content area
- **AND** the content area MAY show a start page or remain blank

#### Scenario: Application UI remains usable without a page
- **WHEN** no web page is loaded
- **THEN** the application UI SHALL remain interactive
- **AND** the user SHALL be able to open a URL or the media library

### Requirement: View composition

The application SHALL compose its window from a trusted application view and at least one untrusted web content view, and SHALL keep only one content view attached at a time.

#### Scenario: Create the standard views
- **WHEN** the browser window is created
- **THEN** the application SHALL create a trusted UI view using the application UI partition
- **AND** it SHALL create page and agent content views using the shared web partition

#### Scenario: Resize the window
- **WHEN** the window is resized
- **THEN** the application SHALL recompute the content view bounds to the available content rectangle

#### Scenario: Switch between page and agent content
- **WHEN** the user switches from the manual page to the agent page
- **THEN** the application SHALL detach the previous content view and attach the requested content view
- **AND** the detached view SHALL retain its page state

### Requirement: Navigation identity and controls

The application SHALL keep the address bar in sync with the active content view and SHALL support navigation, back, forward, reload, and stop.

#### Scenario: Page navigates
- **WHEN** the active content view finishes a navigation
- **THEN** the address bar SHALL show the committed URL
- **AND** the application UI SHALL show the page title when available

#### Scenario: User submits a URL
- **WHEN** the user enters an address and confirms
- **THEN** the active content view SHALL navigate to that address

#### Scenario: History controls
- **WHEN** the user activates back, forward, reload, or stop
- **THEN** the active content view SHALL perform the corresponding navigation action

### Requirement: Untrusted content isolation

Web content views SHALL render untrusted sites without Node.js, preload scripts, or direct IPC access; only the trusted application view SHALL have a minimal IPC bridge.

#### Scenario: Create a content view
- **WHEN** the application creates a page or agent content view
- **THEN** the view SHALL run with sandboxing and context isolation enabled
- **AND** it SHALL NOT have Node.js integration, a preload script, or the webview tag enabled

#### Scenario: Site attempts privileged access
- **WHEN** a site in a content view attempts to access Node.js or the application IPC bridge
- **THEN** the access SHALL fail

#### Scenario: Trusted UI uses IPC
- **WHEN** the trusted application view calls an exposed IPC method
- **THEN** the main process SHALL validate the channel and arguments before acting
- **AND** the preload SHALL expose only the documented methods

### Requirement: Popup and new-window handling

The application SHALL control how pages open new windows and SHALL NOT create a Node-enabled window from page content.

#### Scenario: Page requests a popup
- **WHEN** a page requests a new window
- **THEN** the application SHALL either open the request in a new content view or deny it
- **AND** it SHALL NOT create a window with Node.js integration

#### Scenario: Page attempts to attach a webview
- **WHEN** a page attempts to attach a webview element
- **THEN** the application SHALL deny the attachment

### Requirement: View lifecycle and shortcuts

The application SHALL support detaching and reattaching content views without losing page state, SHALL destroy views explicitly when closed, and SHALL keep application shortcuts available while a content view has focus.

#### Scenario: Agent runs in the background
- **WHEN** an agent run is active and the user is not watching it
- **THEN** the agent content view SHALL remain alive while detached
- **AND** the user SHALL be able to attach it later without reloading the page

#### Scenario: Close a view
- **WHEN** a content view is closed
- **THEN** the application SHALL destroy its webContents

#### Scenario: Page has keyboard focus
- **WHEN** a content view has keyboard focus and the user presses an application shortcut
- **THEN** the application SHALL handle the shortcut before the page consumes it
