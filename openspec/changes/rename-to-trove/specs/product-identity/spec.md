## ADDED Requirements

### Requirement: Application brand name

The user-visible application name SHALL be `Trove`. Every user-facing product surface SHALL use that name instead of the retired names `Capture Browser` and `browser-media-recorder`.

#### Scenario: Window and menu identity

- **WHEN** the application launches in the production profile
- **THEN** the window title, application menu, and Dock name SHALL read `Trove`
- **AND** no user-visible surface SHALL present `Capture Browser` as the current product name

#### Scenario: Development profile identity

- **WHEN** the application runs the development or test profile
- **THEN** the window title and application name SHALL append the profile label, for example `Trove (Development)`
- **AND** the production application SHALL remain visually distinguishable from the development build

#### Scenario: UI documents

- **WHEN** the user opens the start page, a console section, or the settings page
- **THEN** the page title, the start page heading, and app-naming settings copy SHALL use `Trove`

#### Scenario: macOS permission prompts

- **WHEN** macOS requests camera or microphone access on behalf of web content
- **THEN** the permission usage description SHALL name `Trove`

#### Scenario: Copilot self-identity

- **WHEN** the Copilot composes the product identity block of its system prompt
- **THEN** it SHALL identify itself as the Copilot for `Trove`

### Requirement: Bundle identity

The packaged macOS application SHALL use bundle identifier `com.trove.desktop` and product name `Trove`.

#### Scenario: Packaged bundle

- **WHEN** a `dist:mac*` package is produced
- **THEN** the `.app` bundle SHALL declare `com.trove.desktop` as its bundle identifier
- **AND** the bundle name and archive names SHALL be derived from `Trove`

#### Scenario: Distinct install identity

- **WHEN** the `Trove` bundle is installed on a machine that still has a build using the retired `com.capturebrowser.desktop` identifier
- **THEN** macOS SHALL treat the two as distinct applications
- **AND** the retired bundle SHALL NOT be overwritten

### Requirement: Stable storage and credential namespace

Renaming the product SHALL NOT change the storage or credential namespaces that existing data and secrets depend on.

#### Scenario: Data home preserved

- **WHEN** the renamed application starts against an existing installation
- **THEN** it SHALL still resolve its data home from `BMR_HOME` or the default `.capture-browser` directory
- **AND** it SHALL open existing profile workspaces without a data migration

#### Scenario: Environment overrides preserved

- **WHEN** the desktop or backend reads profile and data-home overrides
- **THEN** `BMR_PROFILE` and `BMR_HOME` SHALL remain the accepted variable names

#### Scenario: Cloud credentials preserved

- **WHEN** the renamed application reads or writes a stored cloud provider key
- **THEN** it SHALL use the existing `com.capturebrowser.*` keychain service names
- **AND** previously stored keys SHALL remain readable without user re-entry

#### Scenario: Workspace admission preserved

- **WHEN** a workspace is opened
- **THEN** it SHALL still be admitted by the `.workspace-profile.json` marker rules

### Requirement: Preserved historical identifiers

Identifiers that describe historical data sources SHALL remain unchanged when the brand changes.

#### Scenario: Legacy migration sources

- **WHEN** the data migration runs
- **THEN** it SHALL continue to read the legacy locations named `browser-media-recorder` and `desktop`
- **AND** those names SHALL remain committed constants rather than brand strings

#### Scenario: Archived planning records

- **WHEN** developers inspect `openspec/changes/archive/`
- **THEN** historical records SHALL retain their original product names and content
