## MODIFIED Requirements

### Requirement: Per-view debugger session

The desktop capture host SHALL attach at most one debugger session to a given web content view, SHALL share that session between capture and agent automation, and SHALL allow different views to run capture sessions concurrently.

#### Scenario: Start capture for a view

- **WHEN** capture is started for a content view
- **THEN** the host SHALL attach one debugger session to that view
- **AND** it SHALL enable the CDP Network domain

#### Scenario: Agent uses the same view

- **WHEN** an agent run observes or automates a view that already has a capture session
- **THEN** the host SHALL reuse the existing debugger session
- **AND** it SHALL NOT attempt a second attach

#### Scenario: Concurrent views capture independently

- **WHEN** two different content views each start capture
- **THEN** each view SHALL own its own debugger session and capture session
- **AND** stopping or detaching one view's session SHALL NOT affect the other

#### Scenario: Stop capture

- **WHEN** capture is stopped or the view is closed
- **THEN** the host SHALL detach that view's debugger session
- **AND** it SHALL NOT detach another view's session

### Requirement: Host-driven capture configuration

The desktop capture host SHALL derive capture behavior from the persisted capture settings for every per-tab session: per-host video mode, global default video mode, enabled video types, capture-videos switch, gap-fill default, and size limits. A per-tab video-mode or gap-fill choice SHALL override the default only for that tab's session.

#### Scenario: Per-host default

- **WHEN** capture starts for a page whose host has a configured video mode
- **THEN** that session SHALL use the mode unless the tab has a session override
- **AND** the session snapshot SHALL report the effective mode

#### Scenario: Global default

- **WHEN** capture starts for a host without a configured mode
- **THEN** the session SHALL use the global default video mode

#### Scenario: Per-tab override

- **WHEN** the user selects a video mode or gap-fill value in the capture panel for a tab
- **THEN** that value SHALL apply only to that tab's session
- **AND** other active sessions SHALL keep their own effective values

#### Scenario: Concurrent sessions share defaults

- **WHEN** settings change while multiple sessions are active
- **THEN** unchanged defaults SHALL apply to every session that has no per-tab override
- **AND** an overridden value SHALL remain in effect only for its tab

#### Scenario: Enabled types and limits

- **WHEN** a video response's MIME type is not in the enabled list, capture videos is off, or a size limit is exceeded
- **THEN** the host SHALL skip the response
- **AND** it SHALL record the skip reason in the owning tab's session

### Requirement: Capture gating and session events

The desktop capture host SHALL capture only for views that the user or an agent run has explicitly opted in, and SHALL report capture events to the application UI with the owning tab id.

#### Scenario: View without opt-in

- **WHEN** a content view has not been opted in by the user or an agent run
- **THEN** the host SHALL NOT attach a capture session to it

#### Scenario: Capture produces an event

- **WHEN** a candidate is saved, skipped, duplicated, or fails
- **THEN** the host SHALL emit a capture event carrying the owning tab id
- **AND** the owning session SHALL record it in its bounded event log

#### Scenario: Capture session ownership

- **WHEN** a content view owns an active capture session
- **THEN** only that view's tab SHALL report that session
- **AND** another view SHALL NOT report it as its own

#### Scenario: Concurrent session events

- **WHEN** two tabs capture at the same time
- **THEN** each event SHALL be attributed to its owning tab
- **AND** a consumer filtering by tab SHALL see only that tab's events
