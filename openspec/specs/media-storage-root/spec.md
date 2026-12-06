# media-storage-root Specification

## Purpose
TBD - created by archiving change add-media-storage-root. Update Purpose after archive.
## Requirements
### Requirement: Media storage root configuration

The app SHALL persist a `mediaStoragePath` runtime setting that selects where media blobs are stored. An empty value SHALL mean `<workspace>/blobs`; a non-empty value SHALL mean blob files are stored directly in that directory. There SHALL be no separate enabled flag.

#### Scenario: Default storage root

- **WHEN** `mediaStoragePath` is empty
- **THEN** media blobs SHALL be read from and written to `<workspace>/blobs/<hash>.<ext>`
- **AND** the local workspace SHALL continue to hold `vfs.db`, `config.json`, and `thumbnails/`

#### Scenario: Custom storage root

- **WHEN** `mediaStoragePath` is set to a writable directory
- **THEN** new media blobs SHALL be written directly as `<mediaStoragePath>/<hash>.<ext>`
- **AND** they SHALL NOT also be copied into the workspace
- **AND** metadata, configuration, and thumbnails SHALL remain in the local workspace

#### Scenario: Clearing the path

- **WHEN** the user clears the media storage path and saves
- **THEN** the app SHALL return to `<workspace>/blobs` after the required restart

#### Scenario: Trimmed value

- **WHEN** a path is saved with surrounding whitespace
- **THEN** the app SHALL persist the trimmed value

#### Scenario: Extension visibility

- **WHEN** the desktop console calls `getConfig`
- **THEN** the response SHALL include `mediaStoragePath`

### Requirement: Storage root validation and availability

The app SHALL validate a saved media storage path before persisting it: absolute, existing, a directory, writable, and not a filesystem root. The app SHALL NOT create the directory. If a configured root is unavailable, blob-dependent operations SHALL fail with an explicit storage-unavailable error instead of falling back to local storage or spooling.

#### Scenario: Reject an invalid path

- **WHEN** the user saves a relative path, a missing directory, a non-directory, an unwritable directory, or a filesystem root
- **THEN** the app SHALL reject the update with an actionable reason
- **AND** it SHALL NOT persist or activate the rejected path

#### Scenario: Unmounted volume

- **WHEN** the configured root is under `/Volumes/<name>` and that volume is not mounted
- **THEN** the app SHALL treat the root as unavailable
- **AND** it SHALL NOT create the mount point or any directory beneath it

#### Scenario: Capture with unavailable root

- **WHEN** a file is captured while the configured root is missing or unwritable
- **THEN** the capture SHALL fail with a visible storage-unavailable error
- **AND** the app SHALL NOT write the blob to the local workspace as a fallback

#### Scenario: Startup with an invalid root

- **WHEN** the app starts with a configured root that is no longer valid
- **THEN** it SHALL log the failure and surface it in Settings
- **AND** blob-dependent reads and writes SHALL fail until the user fixes the path

### Requirement: Atomic blob writes

Blob writes SHALL remain atomic inside the active storage root. Temporary files SHALL live on the same filesystem as the final destination and SHALL be removed when a write fails.

#### Scenario: Atomic rename

- **WHEN** a blob is written to the active root
- **THEN** the app SHALL write a temporary file inside that root
- **AND** it SHALL rename it to `<hash>.<ext>` only after the write completes

#### Scenario: Failed write cleanup

- **WHEN** a blob write fails
- **THEN** the temporary file SHALL be removed
- **AND** no partial blob SHALL be visible under the hash name

#### Scenario: Local metadata and thumbnails

- **WHEN** a blob is stored in a custom root
- **THEN** its metadata row, configuration, and generated thumbnail SHALL remain in the local workspace

### Requirement: Restart-required path changes

Changing the media storage path SHALL require a backend restart to take effect. The old root SHALL remain active until the restart completes.

#### Scenario: Save prompts a restart

- **WHEN** the user saves a different valid media storage path
- **THEN** the app SHALL persist it and report that a restart is required
- **AND** the UI SHALL show a restart prompt

#### Scenario: Old root stays active

- **WHEN** a new path is saved but the backend has not restarted
- **THEN** blob reads and writes SHALL continue to use the previous root

#### Scenario: Restart applies the path

- **WHEN** the backend restarts after the path change
- **THEN** blob reads and writes SHALL use the new root

#### Scenario: Restart failure

- **WHEN** the restart fails
- **THEN** the UI SHALL show the failure
- **AND** the previous root SHALL remain active

### Requirement: Existing blobs are not migrated

Changing the media storage root SHALL NOT move existing blobs. The settings UI SHALL warn that existing media must be copied manually, and existing media SHALL become unavailable through the app until its blobs exist in the active root.

#### Scenario: Warning on a custom root

- **WHEN** a non-default media storage path is configured
- **THEN** the settings card SHALL warn that existing blobs are not moved automatically
- **AND** it SHALL identify the previous blob location

#### Scenario: Old media unavailable

- **WHEN** the app reads media whose blob only exists in the previous root
- **THEN** the blob SHALL be reported as missing
- **AND** the metadata row SHALL NOT be deleted

#### Scenario: Manual copy restores access

- **WHEN** the user copies `blobs/*` into the active root
- **THEN** the affected media SHALL become readable again without a database change

#### Scenario: Rollback

- **WHEN** the user sets the path back to the previous root
- **THEN** the media stored there SHALL become readable again after the restart

