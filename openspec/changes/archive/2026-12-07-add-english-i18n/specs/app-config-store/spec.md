## ADDED Requirements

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
