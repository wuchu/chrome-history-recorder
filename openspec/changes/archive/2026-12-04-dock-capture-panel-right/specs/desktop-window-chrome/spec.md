## MODIFIED Requirements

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

#### Scenario: Capture panel top
- **WHEN** the Capture panel is open in Home
- **THEN** it SHALL start below the title band and the address row (96px from the window top)
- **AND** it SHALL extend to the window's bottom edge

#### Scenario: Resize
- **WHEN** the window is resized, the rail is collapsed or expanded, the Chat panel is toggled, or the Capture panel is toggled
- **THEN** the content and right capture-panel bounds SHALL be recomputed from the same layout rules
- **AND** the title band SHALL continue to span the full window width
