# desktop-browser-shell Specification

## Purpose
The desktop application is a single BaseWindow composing a trusted chrome view (left navigation
rail, top bar, global chat column, modals), page content views (Home), trusted section views, and
a Home-only capture overlay. Only one content view is attached at a time.

## Requirements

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

### Requirement: Web downloads use the platform save dialog

The desktop application SHALL NOT maintain an in-application download manager, download list, or download history. Downloads initiated by web content, including link downloads, context-menu save actions, and `webContents.downloadURL`, SHALL use the platform save dialog and SHALL NOT be recorded in application state.

#### Scenario: Page initiates a download

- **WHEN** a page view initiates a file download
- **THEN** the application SHALL present the platform save dialog
- **AND** the selected file SHALL be written to the chosen path
- **AND** cancelling the dialog SHALL leave no file and no download entry

#### Scenario: Context-menu save action

- **WHEN** the user chooses 保存图片 or 保存媒体 from a page context menu
- **THEN** the application SHALL present the platform save dialog for the media URL
- **AND** it SHALL NOT add an entry to any application download list

#### Scenario: No download destination in the rail

- **WHEN** the user inspects the navigation rail
- **THEN** 下载 SHALL NOT be presented as a destination

### Requirement: Untrusted content isolation

Page views SHALL render untrusted sites without Node.js, preload scripts, or direct IPC access. Trusted section views MAY use an app-approved preload and SHALL be restricted to application-owned routes.

#### Scenario: Create a page content view

- **WHEN** the application creates a page content view
- **THEN** the view SHALL run with sandboxing and context isolation enabled
- **AND** it SHALL NOT have Node.js integration, a preload script, or the webview tag enabled

#### Scenario: Create a section view

- **WHEN** the application creates a section view
- **THEN** it SHALL use the trusted app partition and app-approved preload
- **AND** it SHALL NOT navigate to arbitrary web URLs

#### Scenario: Site attempts privileged access

- **WHEN** a site in a page view attempts to access Node.js or the application IPC bridge
- **THEN** the access SHALL fail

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

The application SHALL support detaching and reattaching page and section views without losing state, SHALL destroy page views explicitly when their tab is closed, and SHALL keep application shortcuts available while a content view has focus.

#### Scenario: AI-owned page tab runs in the background

- **WHEN** the copilot controls a page tab that is not active
- **THEN** that tab's content view SHALL remain alive while detached
- **AND** the user SHALL be able to activate it later without reloading the page

#### Scenario: Section view remains alive

- **WHEN** the user switches away from a section destination
- **THEN** the section view SHALL remain alive while detached
- **AND** reopening the destination SHALL show the existing view without recreating it

#### Scenario: Close a page tab

- **WHEN** a page tab is closed
- **THEN** the application SHALL destroy its webContents
- **AND** the last user page tab SHALL remain protected
- **AND** section views SHALL NOT be closed by page-tab actions

#### Scenario: Page has keyboard focus

- **WHEN** a content view has keyboard focus and the user presses an application shortcut
- **THEN** the application SHALL handle the shortcut before the page consumes it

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
