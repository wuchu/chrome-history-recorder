## MODIFIED Requirements

### Requirement: React Copilot island

The trusted chrome renderer SHALL mount the Copilot chat inside a global right chat column that is available across all navigation destinations. Both the chat column and the surrounding trusted shell SHALL be React components provided by the `ui` package.

#### Scenario: Mount the chat
- **WHEN** the chrome renderer loads
- **THEN** it SHALL mount the Copilot chat in the global chat column
- **AND** the shell, navigation rail, top bar, page tabs, section surfaces, capture panel, menus, and overlays SHALL render from the same React application
- **AND** the chat column SHALL remain available when the user switches between Home and section destinations

#### Scenario: Unmount or reload
- **WHEN** the trust shell reloads
- **THEN** the chat component SHALL clean up Copilot subscriptions before remounting
- **AND** it SHALL NOT leave duplicate send/control listeners

### Requirement: Local chat bundle

The Copilot chat SHALL be built locally by the `ui` package with Vite and bundled into the packaged application. It SHALL NOT load React, Ant Design, Ant Design X, or chat assets from a CDN or remote URL.

#### Scenario: Packaged launch
- **WHEN** the packaged app opens the chrome renderer
- **THEN** the chat bundle and styles SHALL load from the application bundle
- **AND** chat SHALL remain usable offline

#### Scenario: Build outputs
- **WHEN** the desktop build runs
- **THEN** the `ui` build SHALL produce the chat bundle and styles alongside the other desktop UI assets under the packaged renderer output
- **AND** electron-builder SHALL include those outputs
