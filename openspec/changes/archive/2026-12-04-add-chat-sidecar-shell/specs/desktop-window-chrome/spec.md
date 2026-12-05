## MODIFIED Requirements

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

### Requirement: Chrome layout above content

Content views SHALL be laid out from the window's top edge through the title band, not below a native title bar. A docked chat column SHALL occupy the right edge below the title band; a floating chat sidecar SHALL NOT occupy window layout space.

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

#### Scenario: Capture panel top
- **WHEN** the Capture panel is open in Home
- **THEN** it SHALL start below the title band and the address row (96px from the window top)
- **AND** it SHALL extend to the window's bottom edge

#### Scenario: Resize
- **WHEN** the window is resized, the rail is collapsed or expanded, the Chat panel is toggled, or the Capture panel is toggled
- **THEN** the content, docked chat, and right capture-panel bounds SHALL be recomputed from the same layout rules
- **AND** a floating chat sidecar's bounds SHALL be resynchronized without changing the window layout
- **AND** the title band SHALL continue to span the full window width
