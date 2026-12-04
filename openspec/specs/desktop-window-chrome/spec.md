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

The trusted chrome UI SHALL render a full-width title band at the top of the window, above the navigation rail and the Chat column, with a traffic-light reserved area at its leading edge.

#### Scenario: Render the band
- **WHEN** the trusted chrome UI loads
- **THEN** it SHALL render a 44px-high title band spanning the full window width
- **AND** the band's leading 80px SHALL be reserved for the traffic lights and SHALL contain no interactive controls
- **AND** the navigation rail and the Chat column SHALL begin below the band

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

Content views and the Chat column SHALL be laid out from the window's top edge through the title band, not below a native title bar.

#### Scenario: Content top on Home
- **WHEN** Home is the active destination
- **THEN** the Home toolbar SHALL start immediately below the title band
- **AND** the page content view SHALL start below the title band and the address row (96px from the window top)

#### Scenario: Content top on a section
- **WHEN** a non-Home destination is active
- **THEN** the section content view SHALL start immediately below the title band (44px from the window top)

#### Scenario: Chat column top
- **WHEN** the Chat column is open
- **THEN** it SHALL start immediately below the title band
- **AND** the previous empty 44px top padding SHALL NOT be rendered

#### Scenario: Resize
- **WHEN** the window is resized, the rail is collapsed or expanded, or the Chat panel is toggled
- **THEN** the content and capture-overlay bounds SHALL be recomputed from the same layout rules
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
