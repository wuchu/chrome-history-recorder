## MODIFIED Requirements

### Requirement: React Copilot island

The trusted chrome renderer SHALL mount the Copilot chat as a React island inside a global right chat column that is available across all navigation destinations, while the navigation rail, top bar, page tabs, section views, bottom Capture panel, menus, and overlays remain on the existing trusted plain-DOM shell.

#### Scenario: Mount the island
- **WHEN** the chrome renderer loads
- **THEN** it SHALL mount a single React root in the global chat column
- **AND** the rest of the shell SHALL continue to use its existing renderer
- **AND** the chat column SHALL remain available when the user switches between Home and section destinations

#### Scenario: Unmount or reload
- **WHEN** the trust shell reloads
- **THEN** the island SHALL clean up Copilot subscriptions before remounting
- **AND** it SHALL NOT leave duplicate send/control listeners
