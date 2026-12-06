## ADDED Requirements

### Requirement: Media archive module is retired

The app SHALL NOT produce or claim archive tasks after the archive module is removed. Pending and processing archive rows SHALL be marked `skipped` at startup with a retirement reason, and completed history SHALL remain queryable. Media storage SHALL be configured through `mediaStoragePath` instead of archive settings.

#### Scenario: No new archive tasks

- **WHEN** a file is captured
- **THEN** the app SHALL NOT create an archive task

#### Scenario: Legacy archive rows are retired

- **WHEN** the app starts with pending or processing archive tasks
- **THEN** they SHALL be marked `skipped`
- **AND** completed archive history SHALL remain readable

#### Scenario: Storage root replaces archive destination

- **WHEN** the user configures where media should be stored
- **THEN** the app SHALL use the media storage root setting
- **AND** archive enable/interval/concurrency controls SHALL NOT exist

## REMOVED Requirements

### Requirement: Archive destination is a mounted local directory

**Reason**: Archive copies are replaced by a configurable media storage root where blobs are written directly.

**Migration**: See `media-storage-root`; no second copy is produced.

### Requirement: Activation baseline

**Reason**: There is no archive activation state; the storage root is simply where new blobs are written from the first capture after it is configured.

**Migration**: No baseline is needed; existing blobs are not migrated automatically.

### Requirement: Archive work runs as tasks in the unified queue

**Reason**: The archive task type, runner, and queue production are removed.

**Migration**: Pending/processing archive tasks are marked `skipped` on startup; new media is written directly to the storage root.

### Requirement: Hash-based destination names and atomic writes

**Reason**: Archive-specific destination rules are replaced by the storage root layout, which keeps hash names and atomic writes.

**Migration**: See `media-storage-root` atomic blob writes.

### Requirement: Infinite failure retry

**Reason**: There is no archive retry queue; blob write failures surface immediately.

**Migration**: Fix the mount/path and capture again; no background retry is introduced.

### Requirement: Destination change backfills since activation

**Reason**: There is no activation baseline or backfill process.

**Migration**: Changing the root affects new writes only; move existing blobs manually.

### Requirement: One-way archive

**Reason**: The one-way copy behavior is obsolete because there is no second copy.

**Migration**: None.

### Requirement: Restored files resume archiving

**Reason**: Restored files remain in the active storage root and need no archive step.

**Migration**: None; restore keeps using the current root.

### Requirement: Archive concurrency configuration

**Reason**: Archive concurrency and interval settings are removed.

**Migration**: No user-facing equivalent.

### Requirement: Archive enabled state controls processing

**Reason**: The enable switch and interval scheduling are removed; an empty path means default storage and a configured path is active.

**Migration**: Use the media storage directory setting in Settings.

### Requirement: Development archive confinement

**Reason**: Development no longer archives files.

**Migration**: Use an isolated profile with a test storage root when exercising storage behavior.
