# desktop-global-navigation Specification

## Purpose
The desktop application uses a persistent, collapsible left navigation rail as its single
application-level navigation. 首页 is the browser; 媒体库 / 标签 / 任务 / 自动任务 / 设置 are trusted
section destinations selected from the rail. The active destination and rail state persist across
restarts, while browser page tabs belong to Home only.
## Requirements
### Requirement: Global navigation rail

The desktop application SHALL render a persistent left navigation rail as the sole application-level navigation, presenting 首页, 媒体库, 标签, 自动任务, and 设置 in a stable order. Exactly one destination SHALL be active at a time, and the rail SHALL remain interactive regardless of what content is shown.

#### Scenario: Render the rail on launch
- **WHEN** the application starts
- **THEN** the left navigation rail SHALL be visible with the five destinations
- **AND** 首页 SHALL be the active destination by default

#### Scenario: Switch destination
- **WHEN** the user selects a destination in the rail
- **THEN** that destination SHALL become active
- **AND** the previously active destination's view SHALL be detached, not destroyed
- **AND** the previously active destination's state SHALL be preserved for when it is shown again

#### Scenario: Collapse and expand the rail
- **WHEN** the user collapses the rail
- **THEN** it SHALL show icons only and the content region SHALL widen
- **WHEN** the user expands the rail
- **THEN** it SHALL show icons and labels and the content region SHALL narrow
- **AND** the collapsed state SHALL be persisted

#### Scenario: Content never overlaps the rail
- **WHEN** any page or section content is displayed
- **THEN** it SHALL be laid out to the right of the rail and SHALL NOT cover it

### Requirement: Home owns the browser

The 首页 destination SHALL be the only destination that hosts the browser — the page-tab strip, address bar, active page view, and right-side capture panel. Browser tabs SHALL exist only to browse external web pages.

#### Scenario: Browser chrome only on Home
- **WHEN** a non-Home destination (媒体库, 标签, 自动任务, or 设置) is active
- **THEN** the page-tab strip, address bar, and right-side capture panel SHALL be hidden

#### Scenario: Return to Home preserves tabs
- **WHEN** the user returns to 首页
- **THEN** the previously open page tabs and the active page SHALL be preserved without reloading

#### Scenario: Page tabs are external browsing only
- **WHEN** the browser creates a tab
- **THEN** it SHALL be a page tab
- **AND** trusted application surfaces SHALL NOT appear in the browser tab strip

#### Scenario: Opening a page from another destination
- **WHEN** a URL or page tab is opened while a non-Home destination is active
- **THEN** the application SHALL activate 首页
- **AND** the requested page SHALL be shown as a page tab in Home

#### Scenario: Returning to Home restores the capture dock
- **WHEN** the Capture panel was open before the user left 首页
- **THEN** returning to 首页 SHALL show the right-side capture panel in its previous open state
- **AND** the Home content view SHALL be narrowed by the panel width

### Requirement: Section destinations render trusted surfaces

媒体库, 标签, 自动任务, and 设置 SHALL render as full-area trusted section views that occupy the content region beside the rail. When the chat is docked, the content region SHALL exclude the 400px docked chat column.

#### Scenario: Open the media library
- **WHEN** the user selects 媒体库
- **THEN** the masonry media library SHALL fill the content region

#### Scenario: Open tags
- **WHEN** the user selects 标签
- **THEN** the tag governance surface SHALL fill the content region

#### Scenario: Open automations
- **WHEN** the user selects 自动任务
- **THEN** the standard automation task list, including the seeded 自动打标签 and 自动重命名 tasks, SHALL fill the content region

#### Scenario: Open settings
- **WHEN** the user selects 设置
- **THEN** the merged settings page SHALL fill the content region

#### Scenario: Docked chat beside a section
- **WHEN** the chat is docked while a section destination is active
- **THEN** the section view SHALL end 400px before the window's right edge
- **AND** the docked chat column SHALL occupy that 400px

### Requirement: Headerless section pages

Each non-Home section surface SHALL delegate its destination title to the title band, SHALL NOT render a duplicate page-level title or subtitle header, and SHALL keep the functional controls that previously lived in that header reachable from the page.

#### Scenario: No duplicate title
- **WHEN** the user opens 媒体库, 标签, 自动任务, or 设置
- **THEN** the page SHALL NOT render its own title and subtitle header
- **AND** the destination title SHALL remain visible in the title band

#### Scenario: Media library controls remain
- **WHEN** the 媒体库 page renders without its title header
- **THEN** the 媒体库 / 回收站 view switch, the item total, the trash size, and the VFS connection state SHALL be shown in the title band
- **AND** the trash bulk actions SHALL remain reachable inside the page
- **AND** switching to 回收站 SHALL remain possible without a page-level title

#### Scenario: Tags refresh remains
- **WHEN** the 标签 page renders without its title header
- **THEN** the refresh-tag action SHALL remain reachable from the AI tag vocabulary card

### Requirement: Uniform section page inset

Every non-Home section page SHALL inset its content by a uniform 6px from the content region edges while continuing to fill the content region. Padding inside cards, search rows, and other controls SHALL remain governed by those controls.

#### Scenario: Consistent inset across sections
- **WHEN** any of 媒体库, 标签, 自动任务, or 设置 is active
- **THEN** the page content SHALL be inset 6px from the top, right, bottom, and left content edges
- **AND** the first row of cards or controls SHALL align on that inset

#### Scenario: Media library fills the inset region
- **WHEN** the 媒体库 page renders
- **THEN** the masonry library surface SHALL fill the content region inside the 6px inset
- **AND** search, filtering, selection, and the media grid SHALL continue to work

### Requirement: Navigation state persistence

The active destination and the rail collapsed state SHALL persist across restarts, and the browser tab session SHALL continue to restore into Home.

#### Scenario: Restart restores destination and rail
- **WHEN** the application restarts
- **THEN** the last active destination and the rail collapsed state SHALL be restored
- **AND** an invalid or missing value SHALL fall back to 首页 and the default rail state

#### Scenario: Browser tabs restore into Home
- **WHEN** the application restarts
- **THEN** restored browser page tabs SHALL belong to Home
- **AND** section views SHALL be recreated on demand rather than restored as browser tabs

### Requirement: Glass navigation rail surface

When native glass is active, the persistent left navigation rail SHALL render over the glass backdrop with a translucent surface tint. Its destination order, interaction, active state, collapse behavior, and content-region layout SHALL be unchanged.

#### Scenario: Render the rail on glass
- **WHEN** the app runs on a glass-capable macOS configuration with glass enabled
- **THEN** the navigation rail background SHALL be translucent and the glass material SHALL be visible behind it
- **AND** the five destinations, icons, labels, hover treatment, and active treatment SHALL render as before
- **AND** the rail SHALL remain interactive while browser or section content is shown

#### Scenario: Collapse and expand over glass
- **WHEN** the user collapses or expands the rail
- **THEN** the glass region behind the rail SHALL follow the rail width
- **AND** icons-only and icon-plus-label rendering SHALL be unchanged
- **AND** content SHALL still be laid out to the right of the rail without overlap

#### Scenario: Opaque rail fallback
- **WHEN** glass is unavailable
- **THEN** the navigation rail SHALL use its existing opaque surface
- **AND** all navigation behavior SHALL be unchanged

### Requirement: Borderless rail collapse toggle

The navigation rail's collapse/expand toggle SHALL render without a border and without a resting fill. Hovering it SHALL apply a soft rounded highlight and a brighter icon. The toggle SHALL NOT render a border in any state, and its placement, size, hit area, and collapse/expand behavior SHALL remain unchanged.

#### Scenario: Rest state

- **WHEN** the rail collapse toggle renders at rest
- **THEN** it SHALL show no border and no resting fill
- **AND** its icon SHALL use the muted foreground color
- **AND** its placement at the rail's bottom and its hit area SHALL be unchanged

#### Scenario: Hover feedback

- **WHEN** the pointer hovers the collapse toggle
- **THEN** it SHALL show a rounded highlight background consistent with the rail's destination hover treatment
- **AND** its icon SHALL switch to the primary foreground color
- **AND** it SHALL NOT add a border

#### Scenario: Glass and opaque fallbacks

- **WHEN** native glass is active
- **THEN** the toggle SHALL stay transparent over the rail's glass tint at rest and SHALL keep the hover highlight
- **WHEN** glass is unavailable or reduced transparency is requested
- **THEN** the same borderless resting and hover treatments SHALL apply

#### Scenario: Behavior unchanged

- **WHEN** the user activates the collapse toggle
- **THEN** the rail SHALL collapse or expand exactly as before
- **AND** the collapsed state SHALL still be persisted

