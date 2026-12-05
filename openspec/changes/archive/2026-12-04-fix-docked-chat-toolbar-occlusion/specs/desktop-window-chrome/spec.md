## MODIFIED Requirements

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
