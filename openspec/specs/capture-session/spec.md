# Capture Session

## Purpose

Maintain a single tab-scoped capture session with counters, a bounded event log, a restorable snapshot, and a stopped-session summary.
## Requirements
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

### Requirement: Session counters
The system SHALL maintain counters for the active session and update them from session-scoped events.

The counters SHALL include saved count, duplicate count, skipped count, failed count, saved bytes, saved image count, saved video count, AI pending count, AI processing count, AI completed count, AI failed count, AI skipped count, queued video count, downloading video count, assembling video count, completed buffered video count, and incomplete buffered video count.

#### Scenario: Increment on save
- **WHEN** a media resource is saved as a new file in the session
- **THEN** the saved count SHALL increase by one
- **AND** the saved bytes SHALL increase by the file size
- **AND** the image or video count SHALL increase according to the MIME type

#### Scenario: Count duplicates separately
- **WHEN** a captured resource matches an existing content hash
- **THEN** the duplicate count SHALL increase by one
- **AND** the saved count SHALL NOT increase

#### Scenario: Count skips and failures
- **WHEN** a capture is skipped by a capture rule
- **THEN** the skipped count SHALL increase by one
- **WHEN** a capture fails
- **THEN** the failed count SHALL increase by one

#### Scenario: Count buffered assembly progress
- **WHEN** an assembly job becomes active for a resource
- **THEN** the assembling video count SHALL reflect the number of active jobs
- **AND** when the job finalizes successfully the completed buffered video count SHALL increase

#### Scenario: Count incomplete buffered video
- **WHEN** an assembly job is discarded because coverage is incomplete
- **THEN** the incomplete buffered video count SHALL increase by one
- **AND** the skipped count SHALL increase by one

#### Scenario: Counters survive navigation
- **WHEN** the session tab navigates to another page
- **THEN** the session counters SHALL retain their values

#### Scenario: AI status is correlated by hash
- **WHEN** an AI task event references a hash saved in the active session
- **THEN** the corresponding AI counter SHALL update for that session
- **AND** a skipped AI outcome SHALL update the AI skipped counter instead of the AI failed counter
- **AND** AI events for hashes outside the session SHALL NOT affect the session counters

### Requirement: Session-scoped capture events
The capture host SHALL emit session-scoped capture events carrying the session tab id, current page URL, event type, timestamp, and available hash and source URL.

The event types SHALL include saved, duplicate, skipped, failed, video candidate, video result, buffered assembly progress, buffered video complete, buffered video skipped, and AI status.

#### Scenario: Emit saved event
- **WHEN** an image or video is saved during the session
- **THEN** the capture host SHALL emit a saved event containing the tab id, page URL, hash, MIME type, size, source URL, and capture time

#### Scenario: Emit duplicate event
- **WHEN** a captured resource matches an existing hash
- **THEN** the capture host SHALL emit a duplicate event containing the tab id, page URL, existing hash, source URL, and capture time

#### Scenario: Emit skip event with reason
- **WHEN** a resource is skipped by a capture rule
- **THEN** the capture host SHALL emit a skipped event containing the tab id, page URL, source URL, and human-readable reason

#### Scenario: Emit failure event
- **WHEN** reading or saving a resource fails
- **THEN** the capture host SHALL emit a failed event containing the tab id, page URL, source URL, and error message

#### Scenario: Emit video pipeline events
- **WHEN** a video candidate is detected, queued, completed, or fails
- **THEN** the capture host SHALL emit the corresponding video event containing the tab id, page URL, source URL, and available hash or error

#### Scenario: Emit buffered assembly events
- **WHEN** an assembly job starts, makes progress, completes, or is discarded
- **THEN** the capture host SHALL emit the corresponding buffered assembly event containing the tab id, page URL, source URL, and available progress, hash, or reason

#### Scenario: Emit AI status for session hashes
- **WHEN** an AI task for a hash saved in the active session is queued, started, completed, fails, or is skipped
- **THEN** the capture host SHALL emit an AI status event correlated to that session
- **AND** a skipped outcome SHALL be distinguishable from a failed outcome

#### Scenario: Events use the page identity at capture time
- **WHEN** a capture event is emitted after the session tab has navigated
- **THEN** the event SHALL carry the page URL associated with the captured resource rather than only the session's latest URL

### Requirement: Bounded session event log
The system SHALL retain a bounded in-memory event log for the active session.

#### Scenario: Bound the log
- **WHEN** more than 200 events have been recorded in the session
- **THEN** the system SHALL retain the newest 200 events
- **AND** the system SHALL discard the oldest events first

#### Scenario: Log entry content
- **WHEN** an event is added to the session log
- **THEN** the entry SHALL include the event type, timestamp, page URL, and any available hash, source URL, size, and reason

#### Scenario: Clear the log without ending the session
- **WHEN** the user clears the session event log
- **THEN** the event log SHALL become empty
- **AND** the session SHALL remain active
- **AND** the session counters SHALL remain unchanged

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

### Requirement: Ephemeral session data
Capture session data SHALL remain ephemeral and SHALL NOT be written to the VFS file index.

#### Scenario: Session data is not persisted in VFS
- **WHEN** a capture session runs
- **THEN** the system SHALL NOT create VFS file records for the session itself
- **AND** the system SHALL NOT expose session history through `listFiles`

#### Scenario: Session data does not become site history
- **WHEN** a session ends or is restored
- **THEN** the system SHALL NOT provide a query for resources captured by a site or page in previous sessions

### Requirement: One-shot capture is independent of the capture session

The capture session model SHALL remain limited to continuous CDP capture, and user-initiated one-shot saves SHALL operate outside it.

#### Scenario: No session created
- **WHEN** the user saves one image or runs a page scan
- **THEN** the system SHALL NOT create a capture session
- **AND** the session status SHALL remain unchanged

#### Scenario: Existing session remains active
- **WHEN** a session is active for tab A and the user performs a one-shot save or scan on tab B
- **THEN** the tab A session SHALL remain active
- **AND** its counters, event log, and start time SHALL remain unchanged

#### Scenario: No debugger attach
- **WHEN** a one-shot save runs
- **THEN** the system SHALL NOT attach or detach the debugger for that tab

#### Scenario: Library visibility
- **WHEN** a one-shot save creates a new library item
- **THEN** the item SHALL be visible through the global media library and `file:captured`
- **AND** it SHALL NOT be added to the session feed or session summary

### Requirement: Buffered assembly progress events
The system SHALL report buffered assembly state as session-scoped events suitable for live display.

#### Scenario: Assembling progress
- **WHEN** bytes are committed to an assembly job
- **THEN** the capture host emits an assembling event containing the source URL, received byte count, and total byte count
- **AND** the event rate is throttled so that rapid chunk writes do not flood the session log

#### Scenario: Buffered video complete
- **WHEN** an assembly job finalizes successfully
- **THEN** the capture host emits a buffered video complete event containing the hash, size, MIME type, source URL, and whether the content was a duplicate

#### Scenario: Buffered video skipped
- **WHEN** an assembly job is discarded
- **THEN** the capture host emits a buffered video skipped event containing the source URL, reason, missing byte count when applicable, and bounded diagnostic detail
- **AND** the detail is omitted or empty when no diagnostic information is available

#### Scenario: Source verification skip is distinguishable from byte incompleteness
- **WHEN** the skip reason is `unverified-source`
- **THEN** the event detail describes the source-verification outcome and matching attempts
- **AND** the missing byte count is absent
- **AND** the user-visible event label does not claim that received bytes are incomplete

#### Scenario: Diagnostic detail is bounded
- **WHEN** a skip event includes diagnostic detail
- **THEN** the detail is truncated to a bounded length suitable for the session event log
- **AND** the detail does not include the complete signed query string

#### Scenario: Assembly events are bounded by the session log
- **WHEN** assembling events exceed the session log capacity
- **THEN** older entries are discarded according to the bounded event log rule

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

