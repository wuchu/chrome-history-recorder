# desktop-window-chrome Specification

## Purpose

Defines the macOS custom window chrome: a hidden native title bar with retained traffic lights, a full-width title band that hosts Home tabs, section titles, and the global Chat toggle, draggable regions, top-edge content layout, and fullscreen behavior.
## Requirements
### Requirement: Custom macOS window title bar

The desktop application SHALL create its main window with a custom macOS title bar that hides the native title bar while keeping the native traffic lights visible and functional.

#### Scenario: Create the main window on macOS
- **WHEN** the desktop app launches on macOS
- **THEN** the main window SHALL be created with `titleBarStyle: 'hiddenInset'`
- **AND** it SHALL set an explicit `trafficLightPosition`
- **AND** the native red/yellow/green window buttons SHALL remain visible and functional
- **AND** the window SHALL keep its native resize edges, shadow, and rounded corners

#### Scenario: Non-macOS fallback
- **WHEN** the app runs on a non-macOS platform
- **THEN** the window SHALL use the standard native frame
- **AND** custom window chrome SHALL be reported as inactive
- **AND** the title band SHALL render without the traffic-light reserved area

### Requirement: Full-width title band

The trusted chrome UI SHALL render a full-width title band at the top of the window, above the navigation rail and content, with a traffic-light reserved area at its leading edge. When the chat is docked, the docked chat column SHALL also begin below the band.

#### Scenario: Render the band
- **WHEN** the trusted chrome UI loads
- **THEN** it SHALL render a 44px-high title band spanning the full window width
- **AND** the band's leading 80px SHALL be reserved for the traffic lights and SHALL contain no interactive controls
- **AND** the navigation rail and the content region SHALL begin below the band
- **AND** a docked chat column, when present, SHALL begin below the band

#### Scenario: Band contents per destination
- **WHEN** Home is the active destination
- **THEN** the band SHALL contain the page tab strip and the new-tab control
- **WHEN** a non-Home destination is active
- **THEN** the band SHALL contain that destination's title
- **AND** in both cases the band SHALL contain the global Chat toggle at its trailing edge

#### Scenario: Traffic lights do not overlap app controls
- **WHEN** the window is shown on macOS with the rail collapsed or expanded
- **THEN** the native traffic lights SHALL remain within the reserved area
- **AND** no tab, title, or interactive control SHALL be placed under the traffic lights

### Requirement: New-tab control adjacent to the tab strip

The title band's new-tab control SHALL sit immediately after the last page tab instead of at the band's trailing edge, and SHALL use a borderless, Chrome-style circular hover treatment.

#### Scenario: Position next to the last tab
- **WHEN** Home is the active destination and the page tabs fit within the title band
- **THEN** the new-tab control SHALL render immediately to the right of the last tab with a small gap
- **AND** the remaining width of the title band SHALL remain a window drag region
- **AND** the global Chat toggle SHALL remain at the trailing edge of the title band

#### Scenario: Borderless circular control
- **WHEN** the new-tab control is at rest
- **THEN** it SHALL render with no border and a transparent background
- **WHEN** the pointer hovers the control
- **THEN** it SHALL show a circular hover background and a brighter icon color
- **AND** it SHALL NOT add a border in any state

#### Scenario: Overflowing tabs
- **WHEN** the page tabs exceed the available width of the tab strip
- **THEN** the tab list SHALL scroll horizontally
- **AND** the new-tab control SHALL remain visible outside the scrolling list at the tab strip's trailing edge

#### Scenario: New tab still opens
- **WHEN** the user activates the new-tab control
- **THEN** the application SHALL create a new page tab as before

### Requirement: Section status controls in the title band

While the 媒体库 destination is active, the trusted chrome SHALL render the media library's status controls at the trailing side of the title band, immediately before the global Chat toggle. The controls SHALL be driven by state published by the media library section view and SHALL NOT require navigating away from the library.

#### Scenario: Show library status controls
- **WHEN** the active destination is 媒体库 and the library has published its state
- **THEN** the title band SHALL show the 媒体库 / 回收站 switch, the current item total, the trash size when in the trash view, and the VFS connection state
- **AND** these controls SHALL appear to the left of the global Chat toggle
- **AND** the destination title SHALL remain visible at the leading side of the band

#### Scenario: Switch the library view from the title band
- **WHEN** the user activates 回收站 in the title band switch
- **THEN** the media library section view SHALL show the trash view
- **AND** the page SHALL NOT navigate to another destination
- **AND** the title band SHALL reflect the new view state

#### Scenario: Hide for other destinations
- **WHEN** a destination other than 媒体库 is active
- **THEN** the media library status controls SHALL NOT be rendered in the title band
- **AND** the Chat toggle SHALL remain at the trailing edge

#### Scenario: Avoid stale state
- **WHEN** the media library has not yet published its toolbar state, or its view is being recreated
- **THEN** the title band SHALL hide the library status controls until fresh state arrives

#### Scenario: Controls remain clickable
- **WHEN** the user clicks a control in the library status area
- **THEN** the control SHALL receive the click instead of starting a window drag
- **AND** the rest of the title band SHALL remain a drag region

### Requirement: Window dragging from the title band

The title band SHALL act as the window drag region, while interactive controls inside it remain clickable.

#### Scenario: Drag the window
- **WHEN** the user presses and drags on a non-interactive area of the title band
- **THEN** the window SHALL move

#### Scenario: Interactive controls remain clickable
- **WHEN** the user clicks a tab, the new-tab button, the Chat toggle, or any input inside the band
- **THEN** the control SHALL receive the click instead of starting a window drag

#### Scenario: Double-click zoom
- **WHEN** the user double-clicks a non-interactive area of the title band
- **THEN** the window SHALL perform the platform's double-click title-bar action

### Requirement: Chrome layout above content

Content views SHALL be laid out from the window's top edge through the title band, not below a native title bar. A docked chat column SHALL occupy the right edge below the title band; a floating chat sidecar SHALL NOT occupy window layout space. While the chat is docked, the Home toolbar row SHALL end at the docked chat column's left edge so no toolbar control is rendered beneath the chat.

#### Scenario: Content top on Home
- **WHEN** Home is the active destination
- **THEN** the Home toolbar SHALL start immediately below the title band
- **AND** the page content view SHALL start below the title band and the address row (96px from the window top)

#### Scenario: Content top on a section
- **WHEN** a non-Home destination is active
- **THEN** the section content view SHALL start immediately below the title band (44px from the window top)

#### Scenario: Docked chat top
- **WHEN** the chat is docked and open
- **THEN** the chat column SHALL start immediately below the title band
- **AND** it SHALL extend to the window's bottom edge
- **AND** it SHALL be 400px wide

#### Scenario: Docked chat leaves the toolbar unobstructed
- **WHEN** the chat is docked and open while Home is the active destination
- **THEN** the Home toolbar row SHALL span from the navigation rail to the docked chat column's left edge
- **AND** the address field, the open control, the zoom controls, the find bar, and the Capture toggle SHALL render fully within the toolbar row and remain clickable
- **AND** no toolbar control SHALL be painted beneath or behind the docked chat column

#### Scenario: Toolbar trailing edge follows the dock
- **WHEN** the chat moves between docked and floating, or between docked and closed
- **THEN** the Home toolbar's trailing edge SHALL follow the docked chat column's left edge while docked
- **AND** it SHALL extend to the window's right edge when the chat is floating or closed
- **AND** the title band SHALL remain full-width in every presentation

#### Scenario: Capture panel top
- **WHEN** the Capture panel is open in Home
- **THEN** it SHALL start below the title band and the address row (96px from the window top)
- **AND** it SHALL extend to the window's bottom edge

#### Scenario: Resize
- **WHEN** the window is resized, the rail is collapsed or expanded, the Chat panel is toggled, or the Capture panel is toggled
- **THEN** the content, docked chat, and right capture-panel bounds SHALL be recomputed from the same layout rules
- **AND** the Home toolbar's trailing inset SHALL track the docked chat column's left edge while the chat is docked
- **AND** a floating chat sidecar's bounds SHALL be resynchronized without changing the window layout
- **AND** the title band SHALL continue to span the full window width

### Requirement: Fullscreen title band

The application SHALL collapse the traffic-light reserved area while the window is in native fullscreen.

#### Scenario: Enter native fullscreen
- **WHEN** the window enters native fullscreen
- **THEN** the chrome UI SHALL be notified of the fullscreen state
- **AND** the traffic-light reserved area SHALL collapse
- **AND** the title band's content SHALL begin at the window's leading edge

#### Scenario: Leave native fullscreen
- **WHEN** the window leaves native fullscreen
- **THEN** the traffic-light reserved area SHALL be restored

#### Scenario: Initial state
- **WHEN** the trusted chrome UI loads
- **THEN** it SHALL receive the current fullscreen and custom-title-bar state before the user interacts with the title band

### Requirement: Chrome-style page tabs

The Home page tab strip SHALL follow Chrome's tab anatomy: tabs SHALL be bottom-anchored in the title band with rounded top corners and square bottom corners, and the active tab SHALL visually attach to the toolbar row. The Home title band SHALL render on a tab-strip frame surface that is distinct from the toolbar surface; the active tab SHALL share the toolbar surface with no border, outline, or shadow; inactive tabs SHALL be transparent with hairline separators between them; and the close affordance SHALL appear on the active, hovered, or focused tab. When native glass is active, the tab-strip frame, toolbar, and active-tab surfaces SHALL be rendered as distinct translucent tints over the shared glass material instead of opaque fills; when glass is unavailable they SHALL remain opaque.

#### Scenario: Active tab attaches to the toolbar
- **WHEN** Home is the active destination
- **THEN** the title band SHALL render on the tab-strip frame surface
- **AND** the active tab SHALL be bottom-anchored with rounded top corners and square bottom corners
- **AND** the active tab SHALL use the toolbar surface with no border, outline, or shadow
- **AND** the Home title band SHALL NOT render a separator line between the tab strip and the toolbar row
- **AND** when glass is active the toolbar surface tint SHALL remain distinguishable from the tab-strip frame tint

#### Scenario: Inactive and hovered tabs
- **WHEN** a page tab is not active
- **THEN** it SHALL render transparent with no outline
- **AND** a hairline divider SHALL separate adjacent inactive tabs
- **AND** the divider SHALL NOT render next to the active or hovered tab
- **WHEN** the pointer hovers an inactive tab
- **THEN** the tab SHALL show a translucent fill with the same top-rounded shape and a brighter title
- **AND** the translucent fill SHALL remain visible over the glass material

#### Scenario: Close affordance
- **WHEN** a closable tab is active, hovered, or contains keyboard focus
- **THEN** its close control SHALL be visible
- **WHEN** a closable tab is inactive, unhovered, and unfocused
- **THEN** its close control SHALL be visually hidden without changing the tab's layout
- **AND** middle-clicking the tab SHALL still close it

#### Scenario: Other destinations keep the band treatment
- **WHEN** a non-Home destination is active
- **THEN** the title band SHALL keep the existing panel surface, or its glass tint equivalent when glass is active
- **AND** it SHALL keep the bottom separator
- **AND** the tab-strip frame surface and tab anatomy rules SHALL NOT apply

#### Scenario: Opaque fallback preserves the tab anatomy
- **WHEN** glass is unavailable on the current platform, macOS version, or accessibility setting
- **THEN** the title band, toolbar, and active tab SHALL use their opaque surfaces
- **AND** the tab anatomy, separators, and close affordance SHALL behave exactly as before

### Requirement: Borderless Home navigation controls

The Home toolbar's back, forward, and reload controls SHALL render without borders or filled backgrounds, SHALL keep their existing hit areas, and SHALL form a tighter cluster than the remaining toolbar controls.

#### Scenario: Resting appearance

- **WHEN** the Home toolbar renders
- **THEN** back, forward, and reload SHALL show no border and a transparent background

#### Scenario: Hover and disabled states

- **WHEN** an enabled navigation control is hovered
- **THEN** it SHALL show a soft rounded hover background and a brighter icon color
- **AND** it SHALL NOT add a border
- **WHEN** a navigation control is disabled
- **THEN** it SHALL remain muted without a border

#### Scenario: Compact spacing

- **WHEN** the three navigation controls render
- **THEN** their inter-control gap SHALL be 2px, tighter than the standard 8px gap between toolbar groups

### Requirement: Title band separator clears the navigation rail

The title band's bottom separator SHALL NOT extend across the navigation rail column. While a non-Home destination is active, the separator SHALL begin at the navigation rail's trailing edge and run to the window's trailing edge, and the band and rail SHALL read as one continuous surface to the left of that edge. The band SHALL remain full-width for dragging and for its contents.

#### Scenario: Non-Home separator starts at the rail

- **WHEN** a non-Home destination (媒体库, 标签, 任务, or 设置) is active
- **THEN** the title band's bottom separator SHALL begin at the navigation rail's trailing edge
- **AND** SHALL run to the window's trailing edge
- **AND** no separator line SHALL be drawn between the title band and the rail

#### Scenario: Corner meets the rail border

- **WHEN** the title band and the navigation rail render on a non-Home destination
- **THEN** the separator's leading edge and the rail's trailing vertical border SHALL meet at a single corner
- **AND** there SHALL be no gap or overlap at the junction

#### Scenario: Rail width changes

- **WHEN** the user collapses or expands the navigation rail
- **THEN** the separator's leading edge SHALL follow the rail's trailing edge
- **AND** the corner SHALL stay aligned in both collapsed and expanded states

#### Scenario: Home band is unchanged

- **WHEN** Home is the active destination
- **THEN** the title band SHALL keep its existing surface without a full-width separator
- **AND** this requirement SHALL NOT add a separator over the rail or the content

#### Scenario: Glass and opaque fallbacks

- **WHEN** native glass is active
- **THEN** the separator SHALL use the glass edge color consistently with the other chrome separators
- **WHEN** glass is unavailable or reduced transparency is requested
- **THEN** the separator SHALL use the standard separator color
- **AND** the separator geometry SHALL be unchanged

### Requirement: Borderless global Chat toggle

The global Chat toggle at the title band's trailing edge SHALL render without a border and without a resting fill. Hovering it SHALL apply a soft rounded highlight and a brighter icon; while the chat is open it SHALL show a persistent selected fill. The toggle SHALL NOT render a border in any state. Its position, hit area, clickability distinct from the drag region, and open/close behavior SHALL remain unchanged.

#### Scenario: Rest state

- **WHEN** the Chat toggle renders at rest
- **THEN** it SHALL show no border and no resting fill
- **AND** its icon SHALL use the muted foreground color
- **AND** its position and hit area SHALL be unchanged

#### Scenario: Hover feedback

- **WHEN** the pointer hovers the Chat toggle
- **THEN** it SHALL show a rounded highlight background
- **AND** its icon SHALL switch to the primary foreground color
- **AND** it SHALL NOT add a border

#### Scenario: Open state

- **WHEN** the chat is open
- **THEN** the Chat toggle SHALL show a persistent selected fill distinct from the hover highlight
- **AND** its icon SHALL use the primary foreground color
- **AND** the selected fill SHALL remain while the toggle is hovered
- **AND** it SHALL NOT add a border

#### Scenario: Glass and opaque fallbacks

- **WHEN** native glass is active
- **THEN** the toggle SHALL stay transparent over the chrome tint at rest and SHALL keep the hover and selected fills
- **WHEN** glass is unavailable or reduced transparency is requested
- **THEN** the same borderless resting, hover, and selected treatments SHALL apply

