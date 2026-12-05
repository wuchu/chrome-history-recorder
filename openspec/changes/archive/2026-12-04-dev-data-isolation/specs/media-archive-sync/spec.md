## ADDED Requirements

### Requirement: Development archive confinement

The archive destination for the development profile SHALL be fixed to `<data-home>/development/archive` and SHALL NOT accept any other configured path. The production profile SHALL keep the existing user-configured mounted-directory behavior.

#### Scenario: Development archive target
- **WHEN** a development-profile worker archives a file
- **THEN** the destination SHALL be `<data-home>/development/archive/<hash>.<ext>`
- **AND** it SHALL use a local filesystem copy with the same atomic write and retry behavior as production

#### Scenario: Development configuration points elsewhere
- **WHEN** the persisted development configuration contains a different archive target
- **THEN** the worker SHALL ignore it and use the fixed development target
- **AND** archive status SHALL expose an error describing the confinement

#### Scenario: Production behavior unchanged
- **WHEN** the profile is production
- **THEN** the archive target SHALL remain user-configured
- **AND** the mounted-directory validation, activation baseline, and reconciliation rules SHALL be unchanged
