## ADDED Requirements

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
