# desktop-capture-host Specification

## Purpose
TBD - created by archiving change add-capture-browser. Update Purpose after archive.
## Requirements
### Requirement: Per-view debugger session

The desktop capture host SHALL attach at most one debugger session to a given web content view, and SHALL share that session between capture and agent automation.

#### Scenario: Start capture for a view
- **WHEN** capture is started for a content view
- **THEN** the host SHALL attach one debugger session to that view
- **AND** it SHALL enable the CDP Network domain

#### Scenario: Agent uses the same view
- **WHEN** an agent run observes or automates a view that already has a capture session
- **THEN** the host SHALL reuse the existing debugger session
- **AND** it SHALL NOT attempt a second attach

#### Scenario: Stop capture
- **WHEN** capture is stopped or the view is closed
- **THEN** the host SHALL detach the debugger session

### Requirement: Image capture parity

The desktop host SHALL detect image responses, read their bodies, and ingest them into the VFS with the same deduplication and eligibility rules as the extension.

#### Scenario: Image response detected
- **WHEN** a captured response has an image MIME type
- **AND** the response is within the configured size limit
- **THEN** the host SHALL read the response body
- **AND** it SHALL ingest the bytes into the VFS

#### Scenario: Duplicate image
- **WHEN** an ingested image has the same content hash as an existing file
- **THEN** the host SHALL report the result as a duplicate without creating a second file

#### Scenario: Oversized or unsupported response
- **WHEN** a response exceeds the configured size limit or has an unsupported type
- **THEN** the host SHALL skip it and record the reason

### Requirement: Video re-download parity

The desktop host SHALL support the `re-download` video mode by re-fetching complete video URLs with the active session's credentials.

#### Scenario: Video response detected in re-download mode
- **WHEN** the capture mode for the page host is `re-download`
- **AND** a response is identified as an eligible video
- **THEN** the host SHALL record a download candidate
- **AND** it SHALL fetch the complete resource using the shared web session
- **AND** it SHALL ingest the fetched bytes

#### Scenario: Re-download fails
- **WHEN** the complete video fetch fails
- **THEN** the host SHALL record the failure in the capture session
- **AND** it SHALL NOT retry indefinitely

### Requirement: Buffer-only video assembly parity

The desktop host SHALL support the `buffer-only` video mode using response byte ranges and SHALL only ingest a video when the observed ranges cover the whole resource or the configured gap-fill succeeds.

#### Scenario: Range responses observed
- **WHEN** the page host uses `buffer-only` mode
- **AND** video responses report content ranges
- **THEN** the host SHALL maintain a range ledger per resource

#### Scenario: Full coverage
- **WHEN** the range ledger covers the entire resource
- **THEN** the host SHALL assemble the resource and ingest it
- **AND** it SHALL verify coverage before completion

#### Scenario: Gaps with gap fill enabled
- **WHEN** the ledger has gaps and gap fill is enabled
- **THEN** the host SHALL request only the missing ranges with the page's credentials
- **AND** it SHALL ingest the resource only after the ledger is complete

#### Scenario: Gaps with gap fill disabled
- **WHEN** the ledger has gaps and gap fill is disabled
- **THEN** the host SHALL discard the assembly
- **AND** it SHALL record a skipped video event with the reason

### Requirement: Separate audio and video track muxing

When a page serves one video as separate audio and video resources, the desktop host SHALL retain both tracks and SHALL produce a single playable file by muxing them before ingest.

#### Scenario: Separate tracks observed
- **WHEN** a video page produces an audio-only resource and a video-only resource for the same page and video session
- **THEN** the host SHALL group the tracks by page and video session
- **AND** it SHALL retain both completed tracks

#### Scenario: Mux succeeds
- **WHEN** both tracks of a grouped video are complete
- **THEN** the host SHALL mux them into one playable file before ingest
- **AND** the ingested asset SHALL contain both audio and video streams

#### Scenario: Mux fails
- **WHEN** muxing fails or the tracks cannot be paired
- **THEN** the host SHALL retain the individual tracks
- **AND** it SHALL record the reason in the capture session

### Requirement: One-shot capture parity

The desktop host SHALL support user-initiated page scanning and one-shot saving of HTTP, data, and blob media without creating a capture session.

#### Scenario: Scan the current page
- **WHEN** the user requests a one-shot scan
- **THEN** the host SHALL collect eligible media candidates from the page
- **AND** it SHALL show the candidates before saving

#### Scenario: Save selected candidates
- **WHEN** the user selects candidates and confirms
- **THEN** the host SHALL ingest the selected media
- **AND** it SHALL NOT create or modify a capture session

### Requirement: Capture gating and session events

The desktop host SHALL capture only for views that the user or an agent run has explicitly opted in, and SHALL report capture events to the application UI.

#### Scenario: View without opt-in
- **WHEN** a content view has not been opted in by the user or an agent run
- **THEN** the host SHALL NOT attach a capture session to it

#### Scenario: Capture produces an event
- **WHEN** a candidate is saved, skipped, duplicated, or fails
- **THEN** the host SHALL emit a capture event
- **AND** an active capture session SHALL record it in its bounded event log

#### Scenario: Capture session ownership
- **WHEN** a content view owns an active capture session
- **THEN** another view SHALL NOT report the same active session

