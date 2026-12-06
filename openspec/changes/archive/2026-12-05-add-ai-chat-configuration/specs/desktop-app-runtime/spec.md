## MODIFIED Requirements

### Requirement: Ollama external dependency

The application SHALL treat Ollama as an external optional dependency for media classification, detect its availability, and allow the user to configure a model. Agent chat SHALL NOT require Ollama and SHALL use the selected chat provider instead.

#### Scenario: Ollama available

- **WHEN** Ollama is reachable
- **THEN** the application SHALL show its status and allow model selection

#### Scenario: Ollama unavailable

- **WHEN** Ollama is not reachable
- **THEN** the application SHALL show a status message
- **AND** capture and archive SHALL continue to work
- **AND** chat SHALL continue when a non-Ollama provider is configured

### Requirement: Internal test builds

The desktop application SHALL support an unsigned internal test package for pre-release verification on real machines. The package SHALL carry every runtime dependency required by its bundled workers so that packaged behavior matches development behavior.

#### Scenario: Build an internal test package

- **WHEN** maintainers build an internal test package
- **THEN** the package MAY be unsigned and SHALL NOT be notarized
- **AND** its version SHALL differ from previous internal test packages
- **AND** it SHALL include the runtime dependency closure of the bundled Pi worker

#### Scenario: Packaged Copilot runtime

- **WHEN** the packaged application runs with a configured available chat provider and the user sends a Copilot chat message
- **THEN** the bundled Pi worker SHALL start successfully
- **AND** the assistant reply SHALL be produced without `MODULE_NOT_FOUND` errors

#### Scenario: Packaged launch and capture

- **WHEN** the packaged application is launched
- **THEN** the embedded backend SHALL start
- **AND** the user SHALL be able to browse and save one media item to the library

### Requirement: Profile-scoped keychain credentials

The desktop SHALL namespace agent provider keychain entries by data profile and by provider id so that development runs cannot read production credentials and one provider cannot read another provider's secret.

#### Scenario: Development keychain lookup

- **WHEN** the development profile reads or writes a provider secret
- **THEN** it SHALL use a development-specific keychain service name
- **AND** it SHALL NOT read the production service entry

#### Scenario: Production keychain lookup

- **WHEN** the production profile reads a provider secret
- **THEN** it SHALL use the production service name unchanged from the previous behavior

#### Scenario: Multiple providers

- **WHEN** two providers have secrets stored in the same profile
- **THEN** each secret SHALL be stored under its own provider id
- **AND** reading one provider's secret SHALL NOT return another provider's secret
