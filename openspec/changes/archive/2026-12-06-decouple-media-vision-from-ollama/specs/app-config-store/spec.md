## ADDED Requirements

### Requirement: No app-level vision target configuration

The app configuration SHALL NOT include a vision endpoint, vision model, or vision concurrency setting. Media vision requests SHALL derive their target from the invoking automation task. Legacy persisted values for removed keys SHALL be ignored on load and dropped on the next persistence.

#### Scenario: Config excludes the vision target

- **WHEN** the desktop console calls `getConfig`
- **THEN** the response SHALL NOT include `ollamaEndpoint`, `visionModel`, or `ollamaMaxConcurrency`

#### Scenario: Legacy keys are ignored

- **WHEN** the persisted configuration contains `ollamaEndpoint`, `visionModel`, or `ollamaMaxConcurrency`
- **THEN** the app SHALL start successfully without applying them
- **AND** the next persisted configuration SHALL NOT contain those keys

## REMOVED Requirements

### Requirement: Ollama chat concurrency configuration

**Reason**: The configurable `ollamaMaxConcurrency` field is removed together with the app-global Ollama client. Vision requests are serialized by the task-scoped client.

**Migration**: No user action is required. A persisted `ollamaMaxConcurrency` value is ignored; media vision processes one request at a time.

## MODIFIED Requirements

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
