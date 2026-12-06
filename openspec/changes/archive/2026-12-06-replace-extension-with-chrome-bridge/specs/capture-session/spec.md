## MODIFIED Requirements

### Requirement: Session identity and tab scope
The system SHALL identify a capture session by its capture target — a local content view or a bridged Chrome connection plus tab — and SHALL record the target kind, target id, target label, current page URL, origin, start time, and status.

#### Scenario: Create local target identity
- **WHEN** a capture session starts for a local content view
- **THEN** the session SHALL record target kind `local`, the view id, the page title, page URL, origin, and start time
- **AND** the session status SHALL be `capturing`

#### Scenario: Create Chrome target identity
- **WHEN** a capture session starts for a bridged Chrome tab
- **THEN** the session SHALL record target kind `chrome`, the connection-scoped tab id, a target label, page URL, origin, and start time
- **AND** the session status SHALL be `capturing`

#### Scenario: Same-target navigation keeps the session
- **WHEN** the session target navigates to a new page without closing
- **THEN** the session SHALL remain active
- **AND** the session's current page URL and origin SHALL update to the new page
- **AND** the session counters and event log SHALL be preserved

#### Scenario: Cross-origin navigation keeps the session
- **WHEN** the session target navigates to a different origin
- **THEN** the session SHALL remain active
- **AND** the session SHALL update its page identity to the new origin instead of ending

#### Scenario: Target title changes update identity
- **WHEN** the session target's title changes
- **THEN** the session SHALL update its recorded target label

### Requirement: Session lifecycle
A capture session SHALL begin only on an explicit capture start and SHALL end on an explicit stop, target close, debugger detach, bridge disconnect, or application shutdown.

#### Scenario: Stop ends the session
- **WHEN** the user stops capture for the session target
- **THEN** the session SHALL end with status `stopped`
- **AND** the system SHALL retain a session summary for display

#### Scenario: Closing the session target ends the session
- **WHEN** the captured view or Chrome tab is closed
- **THEN** the session SHALL end
- **AND** the system SHALL NOT continue capturing in another target

#### Scenario: Debugger detach ends the session
- **WHEN** the capture debugger detaches from the session target for any reason other than an explicit stop
- **THEN** the session SHALL end with an error status when the detach is not a normal target close
- **AND** the session SHALL end with status `stopped` when the target closes normally

#### Scenario: Closing the capture panel does not end the session
- **WHEN** the desktop capture panel is closed while a session is active
- **THEN** the session SHALL continue capturing in its target
- **AND** reopening the panel SHALL restore the session view from a snapshot

#### Scenario: Bridge reconnect does not resume an ended session
- **WHEN** the bridge disconnects and later reconnects while a remote session was active
- **THEN** the previous session SHALL remain ended with its recorded reason
- **AND** the system SHALL NOT silently reattach and continue it

#### Scenario: Application restart clears the session
- **WHEN** the desktop application restarts
- **THEN** the previous session SHALL no longer be active or restorable
