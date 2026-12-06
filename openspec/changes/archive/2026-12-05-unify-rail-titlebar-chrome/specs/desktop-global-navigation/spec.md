## ADDED Requirements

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
