## MODIFIED Requirements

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

## ADDED Requirements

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
