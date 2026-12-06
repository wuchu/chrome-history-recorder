## ADDED Requirements

### Requirement: Per-tab capture sessions

The system SHALL maintain at most one capture session per page tab and SHALL allow sessions on different tabs to run concurrently and independently.

#### Scenario: Start independent sessions

- **WHEN** a capture session is active for tab A and capture is started for tab B
- **THEN** both tabs SHALL report their own active capture session
- **AND** neither session SHALL be ended or reset by starting the other

#### Scenario: Independent progress

- **WHEN** tab A saves media while tab B is also capturing
- **THEN** the saved, duplicate, skipped, and failed counters and events SHALL update only for tab A
- **AND** tab B's snapshot SHALL remain unchanged except for its own captures

#### Scenario: Same-tab start is idempotent

- **WHEN** capture is started for the tab that already owns its active session
- **THEN** the system SHALL return the existing session state
- **AND** the system SHALL NOT reset that tab's counters or event history
- **AND** other tabs' sessions SHALL remain active

#### Scenario: Switching the active tab keeps sessions

- **WHEN** the user, an agent, or session restore changes the active page tab
- **THEN** every active capture session SHALL continue in its owning tab
- **AND** no session SHALL be stopped or mutated by the activation

## MODIFIED Requirements

### Requirement: Session identity and tab scope

The system SHALL identify a capture session by its owning page tab and local content view, and SHALL record the tab id, target id, target label, current page URL, origin, start time, and status.

#### Scenario: Create local target identity

- **WHEN** a capture session starts for the active page tab
- **THEN** the session SHALL record the owning tab id, the view id, the page title, page URL, origin, and start time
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

#### Scenario: Tab identity is the lookup key

- **WHEN** a caller requests, stops, scans, or saves for a session
- **THEN** the caller SHALL identify the owning tab
- **AND** an omitted tab id SHALL resolve to the active page tab

### Requirement: Session lifecycle

A capture session SHALL begin only on an explicit capture start for its tab and SHALL end on an explicit stop for that tab, target close, debugger detach, or application shutdown. Changing the active tab, switching sections, or collapsing the Capture panel SHALL NOT end a session.

#### Scenario: Stop ends the session

- **WHEN** the user stops capture for a tab
- **THEN** that tab's session SHALL end with status `stopped`
- **AND** the system SHALL retain that tab's session summary
- **AND** other tabs' sessions SHALL remain active

#### Scenario: Closing the session target ends the session

- **WHEN** the captured view is closed
- **THEN** that tab's session SHALL end
- **AND** no other tab's capture SHALL be affected

#### Scenario: Debugger detach ends the session

- **WHEN** the capture debugger detaches from the session target for any reason other than an explicit stop
- **THEN** that tab's session SHALL end with an error status when the detach is not a normal target close
- **AND** that tab's session SHALL end with status `stopped` when the target closes normally

#### Scenario: Closing the capture panel does not end sessions

- **WHEN** the desktop capture panel is closed while sessions are active
- **THEN** every session SHALL continue capturing in its tab
- **AND** reopening the panel SHALL restore the active tab's session view from its snapshot

#### Scenario: Changing the active tab does not end sessions

- **WHEN** the active page tab changes while one or more sessions are active
- **THEN** every session SHALL continue in its owning tab
- **AND** the previously active tab's session SHALL remain queryable

#### Scenario: Switching sections does not end sessions

- **WHEN** the active destination changes to 媒体库, 标签, 自动任务, or 设置
- **THEN** every session SHALL continue in its owning tab

#### Scenario: Application restart clears sessions

- **WHEN** the desktop application restarts
- **THEN** no previous session SHALL be active or restorable

### Requirement: Session snapshot and restore

The system SHALL retain one snapshot per open tab for the running desktop session and SHALL discard that tab's snapshot when the tab closes or the application restarts.

#### Scenario: Snapshot content

- **WHEN** a session snapshot is written
- **THEN** it SHALL include the owning tab id, session identity, status, counters, recent saved items, event log, and latest summary when the session is stopped

#### Scenario: Reopen the capture panel

- **WHEN** the capture panel requests a snapshot for the active tab
- **THEN** the capture host SHALL return that tab's current or most recently stopped snapshot
- **AND** it SHALL NOT return another tab's snapshot

#### Scenario: Throttled snapshot writes

- **WHEN** events arrive in rapid succession
- **THEN** the system SHALL throttle snapshot writes so that capture processing is not blocked by storage writes

#### Scenario: Tab close discards the snapshot

- **WHEN** a tab with a retained snapshot is closed
- **THEN** that tab's snapshot SHALL be discarded
- **AND** other tabs' snapshots SHALL remain available

#### Scenario: Application restart clears snapshots

- **WHEN** the desktop application restarts
- **THEN** no previous tab snapshot SHALL be restored

### Requirement: Session summary

The system SHALL retain a summary of each tab's most recently stopped session until a new session starts in that tab or the tab closes. Starting or stopping a session in one tab SHALL NOT replace another tab's summary.

#### Scenario: Summary content

- **WHEN** a session stops
- **THEN** that tab's summary SHALL include the session duration, saved, duplicate, skipped, and failed counts, saved bytes, image and video counts, and the most frequent skip or failure reasons

#### Scenario: New session replaces the summary

- **WHEN** a new session starts in a tab with a retained summary
- **THEN** that tab's previous summary SHALL be replaced
- **AND** other tabs' summaries SHALL remain unchanged

#### Scenario: Summary survives panel reopen

- **WHEN** the user reopens the capture panel on a tab with a retained summary
- **THEN** the panel SHALL display that tab's retained session summary

#### Scenario: Summaries are tab-scoped

- **WHEN** the active tab changes after a session stops
- **THEN** the panel SHALL show the new active tab's state or summary
- **AND** it SHALL NOT show the stopped tab's summary

## REMOVED Requirements

### Requirement: Single active capture session

**Reason**: Replaced by concurrent per-tab capture sessions; a global single active session cannot give each tab its own state or let tabs keep capturing in the background.

**Migration**: Existing capture sessions become per-tab. No stored data changes; sessions were already ephemeral.
