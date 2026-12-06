## MODIFIED Requirements

### Requirement: Image capture parity

The desktop host SHALL detect image responses, read their bodies, and ingest them into the VFS with content-hash deduplication and the configured eligibility rules.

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

### Requirement: Host-driven capture configuration

The desktop capture host SHALL derive capture behavior from the persisted capture settings for local content views: per-host video mode, global default video mode, enabled video types, capture-videos switch, and size limits. An explicit session-level mode chosen in the capture panel SHALL override the host-derived default for that session.

#### Scenario: Per-host default

- **WHEN** capture starts for a page whose host has a configured video mode
- **THEN** the session SHALL use that mode unless the user chose a session override
- **AND** the session snapshot SHALL report the effective mode

#### Scenario: Global default

- **WHEN** capture starts for a host without a configured mode
- **THEN** the session SHALL use the global default video mode

#### Scenario: Session override

- **WHEN** the user selects a video mode in the capture panel
- **THEN** that mode SHALL apply to the current session

#### Scenario: Enabled types and limits

- **WHEN** a video response's MIME type is not in the enabled list, capture videos is off, or a size limit is exceeded
- **THEN** the host SHALL skip the response
- **AND** it SHALL record the skip reason in the session

## REMOVED Requirements

### Requirement: Remote Chrome capture target

**Reason**: External Chrome capture is removed; bridged Chrome tabs are no longer a capture target.

**Migration**: Capture the same page in a desktop content view and start capture there.

### Requirement: Remote target lifecycle

**Reason**: The bridge transport is removed, so there is no remote target lifecycle to manage.

**Migration**: No replacement; local capture sessions keep their existing close, detach, stop, and shutdown behavior.
