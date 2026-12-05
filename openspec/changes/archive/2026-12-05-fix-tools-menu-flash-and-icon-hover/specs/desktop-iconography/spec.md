## ADDED Requirements

### Requirement: Borderless toolbar icon buttons share a hover highlight

The Home toolbar SHALL render back, forward, reload/stop, the tools trigger (更多), and the capture toggle as borderless icon buttons with no resting border and no resting fill. Hovering an enabled one SHALL apply a rounded highlight background that is visibly stronger than the app's default subtle hover tint, and its icon SHALL switch to the primary foreground color. Disabled controls SHALL stay flat.

#### Scenario: Rest state

- **WHEN** the Home toolbar renders
- **THEN** back, forward, reload/stop, 更多, and the capture toggle SHALL show no border and no resting fill
- **AND** their icons SHALL use the muted foreground color
- **AND** the capture dot SHALL remain red
- **AND** hit areas and the trailing control order SHALL be unchanged

#### Scenario: Hover feedback

- **WHEN** the pointer hovers an enabled back, forward, reload/stop, 更多, or capture control
- **THEN** the control SHALL show a rounded highlight background
- **AND** its icon SHALL switch to the primary foreground color
- **AND** the capture dot SHALL keep its red color and capture-state indication

#### Scenario: Disabled navigation controls

- **WHEN** back or forward is disabled
- **THEN** the control SHALL show no border, no fill, and no hover highlight
- **AND** its icon SHALL use the disabled foreground color
