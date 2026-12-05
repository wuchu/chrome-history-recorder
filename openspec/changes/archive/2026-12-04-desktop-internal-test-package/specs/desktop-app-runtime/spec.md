## MODIFIED Requirements

### Requirement: Packaging and update

Public releases of the application SHALL be distributed as a signed and notarized macOS application and SHALL support automatic updates. Internal test builds MAY be distributed without signing, notarization, or automatic updates.

#### Scenario: Install on macOS
- **WHEN** the user installs a public release
- **THEN** macOS SHALL accept the signed, notarized package without manual security bypass

#### Scenario: Update available
- **WHEN** a new public version is available
- **THEN** the application SHALL offer or apply the update according to the configured policy

#### Scenario: Launch at login
- **WHEN** the user enables launch at login
- **THEN** the application SHALL start in the background at login
- **AND** the user SHALL be able to open the window from the menu bar

## ADDED Requirements

### Requirement: Internal test builds

The desktop application SHALL support an unsigned internal test package for pre-release verification on real machines. The package SHALL carry every runtime dependency required by its bundled workers so that packaged behavior matches development behavior.

#### Scenario: Build an internal test package
- **WHEN** maintainers build an internal test package
- **THEN** the package MAY be unsigned and SHALL NOT be notarized
- **AND** its version SHALL differ from previous internal test packages
- **AND** it SHALL include the runtime dependency closure of the bundled Pi worker

#### Scenario: Packaged Copilot runtime
- **WHEN** the packaged application runs with Ollama reachable and the user sends a Copilot chat message
- **THEN** the bundled Pi worker SHALL start successfully
- **AND** the assistant reply SHALL be produced without `MODULE_NOT_FOUND` errors

#### Scenario: Packaged launch and capture
- **WHEN** the packaged application is launched
- **THEN** the embedded backend SHALL start
- **AND** the user SHALL be able to browse and save one media item to the library
