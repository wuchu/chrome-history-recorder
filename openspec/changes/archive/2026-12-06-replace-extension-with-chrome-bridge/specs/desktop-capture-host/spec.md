## ADDED Requirements

### Requirement: Remote Chrome capture target

The desktop capture host SHALL accept a bridged Chrome tab as a capture target with the same detection, eligibility, size-limit, deduplication, mux, and ingest rules as a local view. Remote bytes SHALL be returned to the desktop and ingested through the desktop capture sink; the extension SHALL NOT upload media.

#### Scenario: Start capture on a Chrome tab

- **WHEN** the user starts capture with a connected Chrome tab selected
- **THEN** the host SHALL attach a bridge debugger session to that tab
- **AND** it SHALL create the single active capture session with a Chrome target identity

#### Scenario: Image parity

- **WHEN** a Chrome target receives a supported image response within the size limit
- **THEN** the host SHALL request the body over the bridge
- **AND** it SHALL ingest the bytes with the same duplicate and eligibility rules as a local view

#### Scenario: Buffered video parity

- **WHEN** a Chrome target uses `buffer-only` mode
- **THEN** the host SHALL track byte ranges from forwarded byte-count events
- **AND** it SHALL resolve missing ranges through bridge range fetches before assembling and ingesting
- **AND** it SHALL only ingest a video whose coverage is complete or whose configured gap fill succeeded

#### Scenario: Separate-track mux parity

- **WHEN** a Chrome target yields separate audio-only and video-only resources for the same page and video session
- **THEN** the host SHALL mux them with the desktop muxer before ingest
- **AND** mux failure SHALL retain the individual tracks

#### Scenario: Target identity in the session

- **WHEN** a session captures a Chrome target
- **THEN** the session snapshot SHALL report target kind `chrome`, the connection-scoped tab id, a display label, and the page URL
- **AND** the capture panel SHALL show that label

#### Scenario: Target unavailable

- **WHEN** no bridge client is connected and the user selects a Chrome target
- **THEN** the host SHALL reject the start with a disconnected error
- **AND** it SHALL NOT create a session

### Requirement: Remote target lifecycle

A remote capture session SHALL end when the bridge disconnects, the target tab closes, the user attaches DevTools to the target tab, or the user stops capture. Ending SHALL record a reason and SHALL NEVER leave a half-active remote session.

#### Scenario: Bridge disconnect ends the session

- **WHEN** the bridge connection closes while a remote session is active
- **THEN** the session SHALL end with status `error` and a `bridge-disconnected` reason
- **AND** already ingested media SHALL be preserved

#### Scenario: Tab close ends the session

- **WHEN** the captured Chrome tab is closed
- **THEN** the session SHALL end with a `target-closed` reason
- **AND** the host SHALL detach the bridge session

#### Scenario: DevTools conflict ends the session

- **WHEN** the user attaches DevTools to the captured Chrome tab
- **THEN** the session SHALL end with a `debugger-unavailable` reason
- **AND** the capture panel SHALL show an actionable message

#### Scenario: Manual stop detaches

- **WHEN** the user stops capture for a remote target
- **THEN** the host SHALL detach the bridge session
- **AND** the session SHALL retain its summary

#### Scenario: App quit stops remote capture

- **WHEN** the desktop application quits while a remote session is active
- **THEN** the host SHALL detach the bridge session before shutdown

### Requirement: Host-driven capture configuration

The desktop capture host SHALL derive capture behavior from the persisted capture settings for both local and remote targets: per-host video mode, global default video mode, enabled video types, capture-videos switch, and size limits. An explicit session-level mode chosen in the capture panel SHALL override the host-derived default for that session.

#### Scenario: Per-host default

- **WHEN** capture starts for a page whose host has a configured video mode
- **THEN** the session SHALL use that mode unless the user chose a session override
- **AND** the session snapshot SHALL report the effective mode

#### Scenario: Global default

- **WHEN** capture starts for a host without a configured mode
- **THEN** the session SHALL use the global default video mode

#### Scenario: Session override

- **WHEN** the user selects a video mode in the capture panel
- **THEN** that mode SHALL apply to the current session for either target kind

#### Scenario: Enabled types and limits

- **WHEN** a video response's MIME type is not in the enabled list, capture videos is off, or a size limit is exceeded
- **THEN** the host SHALL skip the response
- **AND** it SHALL record the skip reason in the session
