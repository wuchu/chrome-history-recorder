## RENAMED Requirements

- FROM: `### Requirement: Media archive configuration`
- TO: `### Requirement: Media storage root configuration`

## MODIFIED Requirements

### Requirement: Media storage root configuration

The app SHALL persist the media storage root as part of its runtime configuration and SHALL apply safe defaults when it is missing or invalid. The setting is `mediaStoragePath` (string, default empty). Empty means `<workspace>/blobs`; a non-empty value is the custom blob directory.

The app SHALL migrate a non-empty legacy `mediaArchiveTargetPath` into `mediaStoragePath` and SHALL drop the legacy `mediaArchiveEnabled`, `mediaArchiveIntervalMinutes`, and `mediaArchiveConcurrency` fields.

#### Scenario: Load legacy configuration
- **WHEN** the persisted configuration does not contain `mediaStoragePath`
- **THEN** the app SHALL load it as empty
- **AND** it SHALL NOT fail to start

#### Scenario: Migrate the legacy archive target
- **WHEN** the persisted configuration has a non-empty `mediaArchiveTargetPath`
- **THEN** the app SHALL use that value as `mediaStoragePath`
- **AND** it SHALL ignore the legacy archive enable/interval/concurrency fields

#### Scenario: Trim the path
- **WHEN** a path is saved with surrounding whitespace
- **THEN** the app SHALL persist the trimmed value

#### Scenario: Expose the setting to the extension
- **WHEN** the extension calls `getConfig`
- **THEN** the response SHALL include `mediaStoragePath`
- **AND** it SHALL NOT include media archive fields

#### Scenario: Config does not validate the filesystem
- **WHEN** configuration is loaded or updated through the generic config path
- **THEN** the app SHALL NOT require the directory to exist at that layer
- **AND** filesystem validation SHALL happen through the media storage path update RPC and at startup
