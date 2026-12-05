## ADDED Requirements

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
