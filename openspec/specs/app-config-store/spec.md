# Spec: App Config Store

## Purpose

Own runtime configuration in the app process and expose it to the desktop console through RPC.
## Requirements
### Requirement: App owns configuration

The app SHALL be the source of truth for runtime configuration, persisted in the workspace.

#### Scenario: Persist configuration
- **WHEN** configuration changes
- **THEN** the app SHALL persist the new values to the workspace and apply them to the scheduler, AI client, and transport

#### Scenario: Load configuration on startup
- **WHEN** the app starts
- **THEN** the app SHALL load persisted configuration or fall back to defaults when none exists

### Requirement: Settings read and write through the app

The desktop settings surface SHALL read and write configuration through app RPC.

#### Scenario: Read configuration
- **WHEN** the settings surface loads
- **THEN** it SHALL request the current configuration from the app

#### Scenario: Write configuration
- **WHEN** the user changes a setting
- **THEN** the settings surface SHALL persist the change through app RPC and display a failure if the app rejects it

### Requirement: No app-level vision target configuration

The app configuration SHALL NOT include a vision endpoint, vision model, or vision concurrency setting. Media vision requests SHALL derive their target from the invoking automation task. Legacy persisted values for removed keys SHALL be ignored on load and dropped on the next persistence.

#### Scenario: Config excludes the vision target
- **WHEN** the desktop console calls `getConfig`
- **THEN** the response SHALL NOT include `ollamaEndpoint`, `visionModel`, or `ollamaMaxConcurrency`

#### Scenario: Legacy keys are ignored
- **WHEN** the persisted configuration contains `ollamaEndpoint`, `visionModel`, or `ollamaMaxConcurrency`
- **THEN** the app SHALL start successfully without applying them
- **AND** the next persisted configuration SHALL NOT contain those keys

### Requirement: Per-task concurrency and pause configuration

The app configuration SHALL include independent concurrency and pause fields for `classify`, `rename`, and `archive`.
The concurrency fields SHALL be `classifyConcurrency`, `renameConcurrency`, and `mediaArchiveConcurrency`, each defaulting to `1` and supporting the range `1–8`.
The pause fields SHALL be `classifyPaused` and `renamePaused`, each defaulting to `true`.

#### Scenario: Default per-task settings
- **WHEN** the persisted configuration does not contain the per-task fields
- **THEN** the app SHALL load every concurrency field as `1`
- **AND** it SHALL load `classifyPaused` and `renamePaused` as `true`

#### Scenario: Clamp per-task concurrency
- **WHEN** a persisted or updated per-task concurrency is below `1`, above `8`, or not an integer
- **THEN** the app SHALL clamp or floor it into the `1–8` range

#### Scenario: Persist independent pause states
- **WHEN** the user pauses or resumes one task type
- **THEN** the app SHALL persist only that type's pause field
- **AND** the pause fields of other task types SHALL remain unchanged

#### Scenario: Expose per-task settings to the console
- **WHEN** the desktop console calls `getConfig`
- **THEN** the response SHALL include all per-task concurrency and pause fields

### Requirement: Legacy scheduling configuration migration

The app SHALL migrate legacy scheduling fields without losing user intent and SHALL drop retired vision concurrency fields.

#### Scenario: Drop retired concurrency
- **WHEN** the persisted or imported configuration contains `classificationConcurrency` or `ollamaMaxConcurrency`
- **THEN** the app SHALL NOT apply either value as runtime configuration
- **AND** it SHALL keep every per-task concurrency field at its default unless separately provided

#### Scenario: Migrate legacy pause state
- **WHEN** the persisted or imported configuration contains `classificationPaused` and does not contain `classifyPaused` or `renamePaused`
- **THEN** the app SHALL use the legacy value for both `classifyPaused` and `renamePaused`

#### Scenario: New fields take precedence
- **WHEN** the configuration contains both a new field and its legacy counterpart
- **THEN** the app SHALL use the new field value
- **AND** the legacy value SHALL be ignored

#### Scenario: Drop legacy keys after migration
- **WHEN** the app persists a migrated configuration
- **THEN** the persisted JSON SHALL contain the new fields
- **AND** it SHALL NOT contain `classificationConcurrency`, `classificationPaused`, `ollamaEndpoint`, `visionModel`, or `ollamaMaxConcurrency`

#### Scenario: Migrate before merging defaults
- **WHEN** legacy configuration sets `classificationPaused` to `false` and the new pause fields are absent
- **THEN** the app SHALL migrate the value before applying default values
- **AND** both `classifyPaused` and `renamePaused` SHALL become `false`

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

#### Scenario: Expose the setting to the console
- **WHEN** the desktop console calls `getConfig`
- **THEN** the response SHALL include `mediaStoragePath`
- **AND** it SHALL NOT include media archive fields

#### Scenario: Config does not validate the filesystem
- **WHEN** configuration is loaded or updated through the generic config path
- **THEN** the app SHALL NOT require the directory to exist at that layer
- **AND** filesystem validation SHALL happen through the media storage path update RPC and at startup

### Requirement: Interface language configuration

The app SHALL own the interface language as a persisted configuration field and SHALL treat it as a display-only preference that does not change generated content, backend logs, or stored values.

#### Scenario: Default value is preserved

- **WHEN** the app builds its configuration defaults
- **THEN** the `language` field SHALL default to `zh-CN`
- **AND** the default SHALL NOT change to `en`

#### Scenario: Language is written like any other setting

- **WHEN** the settings surface writes a new `language` value
- **THEN** the app SHALL normalize and persist it in the workspace configuration
- **AND** it SHALL emit the configuration update event that other consumers already observe

#### Scenario: Language change does not alter other configuration

- **WHEN** only the interface language changes
- **THEN** concurrency, capture, storage-path, and prompt-template values SHALL remain unchanged

#### Scenario: Backend text is not localized by this field

- **WHEN** the app logs a diagnostic or composes a prompt
- **THEN** it SHALL NOT select that text from the `language` value
- **AND** it SHALL return machine-readable identifiers for anything the console displays

