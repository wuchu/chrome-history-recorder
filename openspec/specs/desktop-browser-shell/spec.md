# desktop-browser-shell Specification

## Purpose
The desktop application is a single BaseWindow composing a trusted chrome view (left navigation
rail, top bar, global chat column, modals), page content views (Home), trusted section views, and
a Home-only capture overlay. Only one content view is attached at a time.
## Requirements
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

The application SHALL compose its main window from an opaque content backdrop view, a trusted chrome view (full-width title band, left navigation rail, and Home toolbar), page content views, trusted section views, a trusted capture overlay view, and a trusted omnibox suggestion overlay view, and SHALL keep only one content view visible at a time. Content views SHALL be attached the first time they are displayed and MAY remain attached while hidden, so that switching content never requires removing and re-adding the target view. The Copilot surface SHALL be composed separately as a trusted chat window or a trusted docked chat `WebContentsView`, not as a column inside the chrome view.

#### Scenario: Create the standard views

- **WHEN** the browser window is created
- **THEN** the application SHALL create an opaque backdrop view beneath the chrome view and all content views, covering the content rectangle from the title band down, inset by the navigation rail on the left and stopping at the docked chat column's left edge on the right
- **AND** the backdrop color SHALL follow the resolved application theme
- **AND** the application SHALL create a trusted chrome view using the application UI partition
- **AND** the chrome view SHALL render the title band at the window's top edge and SHALL NOT host the Copilot chat
- **AND** it SHALL create at least one page content view using the shared web partition
- **AND** section views SHALL be created on demand the first time a navigation destination is opened, using the trusted app partition
- **AND** the capture overlay view SHALL be created on demand using the trusted application UI partition
- **AND** the omnibox suggestion overlay view SHALL be prepared before first use using the trusted application UI partition and reused for subsequent suggestions
- **AND** the chat host SHALL be created on demand using the trusted application UI partition

#### Scenario: Resize the window

- **WHEN** the window is resized, the navigation rail is collapsed or expanded, or a Chat/Capture panel is toggled
- **THEN** the application SHALL recompute the backdrop, active content view, capture overlay, and omnibox suggestion overlay bounds from the current destination, rail state, panel state, and address-field rectangle
- **AND** when the chat is floating, the backdrop and content view SHALL NOT reserve chat width
- **AND** when the chat is docked, the backdrop and content view SHALL reserve 400px on the right

#### Scenario: Switch between page tabs and sections

- **WHEN** the user activates a page tab while Home is active, or selects a non-Home destination in the rail
- **THEN** the application SHALL hide the previous content view and reveal the requested view
- **AND** the requested view SHALL have been attached the first time it was displayed and SHALL NOT be removed from and re-added to the window by the switch
- **AND** the hidden view SHALL retain its state
- **AND** an open capture overlay SHALL remain above the newly revealed content view and SHALL be shown only while Home is active
- **AND** the omnibox suggestion overlay SHALL be hidden while a non-Home destination is active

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

The application SHALL support hiding and revealing page and section views without losing state, SHALL keep page and section views alive while they are not visible, SHALL destroy page views explicitly when their tab is closed, SHALL replace the closed sole content page tab with a new start-page tab, and SHALL keep application shortcuts available while a content view has focus.

#### Scenario: AI-owned page tab runs in the background

- **WHEN** the copilot controls a page tab that is not active
- **THEN** that tab's content view SHALL remain alive while hidden
- **AND** the user SHALL be able to activate it later without reloading the page

#### Scenario: Section view remains alive

- **WHEN** the user switches away from a section destination
- **THEN** the section view SHALL remain alive while hidden
- **AND** reopening the destination SHALL show the existing view without recreating it

#### Scenario: Close a page tab

- **WHEN** a page tab is closed
- **THEN** the application SHALL destroy its webContents
- **AND** section views SHALL NOT be closed by page-tab actions

#### Scenario: Close the sole content page tab

- **WHEN** the only page tab does not show the start page
- **THEN** the tab SHALL offer a close control
- **AND** closing it SHALL open a new start-page tab and make it active

#### Scenario: Sole start-page tab

- **WHEN** the only page tab shows the start page
- **THEN** the tab SHALL NOT offer a close control
- **AND** close shortcuts SHALL leave it open

#### Scenario: Page has keyboard focus

- **WHEN** a content view has keyboard focus and the user presses an application shortcut
- **THEN** the application SHALL handle the shortcut before the page consumes it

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

### Requirement: Tools menu renders above content

While the Home toolbar tools menu is open, the trusted chrome surface SHALL be layered above the active page, the Capture panel, and a docked Chat column, and the chrome background outside its own controls SHALL be transparent so the covered content remains visible around the menu.

#### Scenario: Open over an opaque web page

- **WHEN** the user opens the tools menu while the active page shows opaque web content
- **THEN** the full menu SHALL render above the page without clipping or occlusion
- **AND** the page SHALL remain visible around the menu
- **AND** every menu item SHALL be clickable

#### Scenario: Open with the Capture panel or docked Chat visible

- **WHEN** the Capture panel is open or the Chat is docked, and the user opens the tools menu
- **THEN** the menu SHALL render above those surfaces
- **AND** those surfaces SHALL remain visible around the menu

#### Scenario: Dismiss the tools menu

- **WHEN** the user chooses an item, presses Escape, or clicks outside the menu
- **THEN** the menu SHALL close
- **AND** the content views SHALL be restored above the chrome surface
- **AND** subsequent pointer input SHALL reach the page

### Requirement: Home toolbar trailing controls

The Home toolbar SHALL place the Capture activity indicator immediately before the tools trigger, and the tools trigger SHALL be the trailing-most toolbar control, aligned to the toolbar row's trailing edge.

#### Scenario: Trailing order

- **WHEN** the Home toolbar renders at any window width
- **THEN** the Capture activity indicator SHALL appear immediately to the left of the 更多 trigger
- **AND** the 更多 trigger SHALL be the last control in the row with no control after it
- **AND** the address field SHALL absorb the remaining width

#### Scenario: Docked Chat trailing edge

- **WHEN** the Chat is docked and the Home toolbar renders
- **THEN** the 更多 trigger SHALL sit at the toolbar row's trailing edge, which ends at the docked Chat column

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

### Requirement: Transparent chrome surface without repaint flashes

The trusted chrome surface SHALL render transparent outside the regions it paints itself (title band, Home toolbar, navigation rail, and modal layers) at all times, not only while the tools menu is open. Opening or closing the tools menu SHALL change view stacking only and SHALL NOT produce a full-window flash of the chrome surface background.

#### Scenario: Open the tools menu over an opaque page

- **WHEN** the user opens the tools menu while the active page shows opaque web content
- **THEN** the window SHALL NOT flash a full-window surface color
- **AND** the page SHALL remain visible around the menu
- **AND** the menu SHALL still render above the active content

#### Scenario: Rest state transparency

- **WHEN** no chrome popover is open
- **THEN** the chrome surface SHALL remain transparent outside its painted regions
- **AND** the title band, Home toolbar, and navigation rail SHALL paint their own theme backgrounds
- **AND** the transparent area SHALL be backed by the content backdrop or by trusted content, section, Capture, or docked Chat views so no uncomposited or desktop-exposing surface is visible

#### Scenario: Modal backdrop stays opaque

- **WHEN** a permission or confirmation dialog is shown above the active page
- **THEN** the dialog layer SHALL paint an opaque panel-colored backdrop beneath its scrim
- **AND** the page SHALL NOT be visible through the backdrop

### Requirement: Gap-free content presentation

The window SHALL NOT expose the desktop through the content rectangle during launch, page-tab switching, or section switching. The content backdrop SHALL be present before any renderer paints, content views SHALL have a transparent view background until their document paints, and revealing a content view SHALL NOT require destroying its compositor surface.

#### Scenario: Cold start with glass active

- **WHEN** the application launches with native glass active
- **THEN** the content rectangle SHALL show the theme-colored backdrop from the first visible frame
- **AND** no frame of the launch sequence SHALL show the desktop through the content rectangle or the chrome bands
- **AND** the window SHALL become visible only after the chrome view has painted (see the window reveal requirement in `desktop-app-runtime`)

#### Scenario: Page-tab switch

- **WHEN** the user activates a page tab that was displayed before
- **THEN** the previous view SHALL be hidden and the requested view revealed without removing and re-adding it
- **AND** the requested view's last painted frame SHALL appear without an intervening transparent or surface-colored frame
- **AND** while a newly created tab is still loading, the content rectangle SHALL show the backdrop instead of the desktop

#### Scenario: First section visit

- **WHEN** the user opens a section destination for the first time
- **THEN** the content rectangle SHALL show the backdrop until the section document paints
- **AND** no intermediate frame SHALL show the desktop
- **AND** the section view SHALL still be created on demand and remain alive after the user switches away

#### Scenario: Repeated section switch

- **WHEN** the user switches between Home and a previously visited section
- **THEN** the destination SHALL appear without a desktop-exposing or full-surface flash
- **AND** the destination view SHALL NOT be recreated

#### Scenario: Overlays survive a switch

- **WHEN** a content switch happens while the Capture panel, omnibox suggestions, or docked Chat is present
- **THEN** each of those surfaces SHALL remain above the active content view after the switch
- **AND** the backdrop SHALL NOT paint over the docked Chat column's glass region

#### Scenario: Theme change

- **WHEN** the resolved theme changes while the window is open
- **THEN** the content backdrop SHALL update to the matching theme surface color
- **AND** no stale light or dark backdrop SHALL remain visible in the content rectangle

#### Scenario: Opaque fallback

- **WHEN** glass is inactive (non-macOS, fullscreen, Reduce Transparency, or the disable switch)
- **THEN** the same gap-free presentation SHALL apply
- **AND** the backdrop color SHALL match the opaque window background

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

