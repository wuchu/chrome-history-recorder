# Spec: Media Archive Sync

## Purpose

Copy captured media from the VFS workspace into a user-configured directory on a mounted local filesystem, using the unified task queue for scheduling and retries, without calling cloud provider APIs or requiring credentials.
## Requirements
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

