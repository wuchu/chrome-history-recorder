## MODIFIED Requirements

### Requirement: Chat toggle and closed indicator

A persistent Chat toggle SHALL remain at the trailing edge of the title band. The toggle SHALL NOT render a closed-state dot or badge in any state. Activating the toggle while closed SHALL open the chat; activating it while open SHALL close it. The open/closed state SHALL persist across restarts.

#### Scenario: No closed indicator

- **WHEN** the Chat toggle renders while the chat is open or closed
- **THEN** the toggle SHALL NOT render a dot or badge

#### Scenario: Toggle in floating and docked modes

- **WHEN** the user activates the toggle in windowed mode
- **THEN** the sidecar window SHALL open or close
- **WHEN** the user activates the toggle in docked mode
- **THEN** the docked column SHALL expand or collapse

#### Scenario: Restore state

- **WHEN** the application restarts
- **THEN** the chat SHALL restore its previous open/closed state
- **AND** the toggle SHALL NOT render a closed-state dot
