## MODIFIED Requirements

### Requirement: Workspace compatibility

The desktop application SHALL use the workspace model under the active data profile. The production profile SHALL be able to open existing media libraries, including unmarked legacy workspaces, without a prior migration; the development profile SHALL only open workspaces inside the development subtree with a development marker.

#### Scenario: Open an existing production workspace
- **WHEN** the production application is pointed at an existing workspace containing `vfs.db`
- **THEN** the application SHALL open it
- **AND** it SHALL adopt an unmarked legacy workspace as production
- **AND** it SHALL NOT require a data migration to read that workspace

#### Scenario: Open the migrated default library
- **WHEN** the operator has run the data migration and starts the production application without overrides
- **THEN** the application SHALL open `<data-home>/production/workspace`

#### Scenario: Development workspace restriction
- **WHEN** the development application resolves a workspace outside `<data-home>/development` or without a development marker
- **THEN** it SHALL refuse to open it
- **AND** it SHALL NOT fall back to the production workspace

#### Scenario: Invalid workspace path
- **WHEN** the configured workspace path is unavailable or invalid
- **THEN** the application SHALL report the reason
- **AND** it SHALL NOT silently fall back to a different workspace

## ADDED Requirements

### Requirement: Profile-scoped runtime identity and storage

The desktop application SHALL resolve its data profile before Electron becomes ready and SHALL derive its runtime identity, storage, and transport configuration from that profile.

Before `app.whenReady()`:

- Electron `userData` SHALL be set to `<data-home>/<profile>/user-data`.
- The application name SHALL identify the development build (for example `Capture Browser (Dev)`) in the development profile.
- Backend ports SHALL be taken from the profile defaults (desktop production `18765`/`18766`, development `18775`/`18776`) or the existing environment overrides.

The desktop host SHALL pass `BMR_PROFILE`, `BMR_HOME`, and the derived workspace expectation to the backend utility process. It SHALL verify the backend's reported profile in the connection handshake before treating the backend as ready, and SHALL refuse to send RPCs to a backend with a different profile.

#### Scenario: Development user data

- **WHEN** the desktop runs unpackaged
- **THEN** Chromium session data, cookies, local storage, omnibox history, agent databases, chat data, preferences, captures, and capture temp files SHALL live under `<data-home>/development/user-data`
- **AND** they SHALL NOT be shared with the production profile

#### Scenario: Development and production run simultaneously

- **WHEN** a packaged production application and an unpackaged development application run at the same time
- **THEN** each SHALL keep its own user data directory, workspace, ports, and single-instance lock
- **AND** neither SHALL observe the other's files or events

#### Scenario: Backend profile propagation

- **WHEN** the desktop spawns the backend utility process
- **THEN** it SHALL set `BMR_PROFILE` and `BMR_HOME` explicitly in the child environment
- **AND** the backend SHALL open the workspace admitted by that profile

#### Scenario: Backend profile mismatch

- **WHEN** the desktop connects to a backend that reports a different profile
- **THEN** it SHALL mark the backend unavailable
- **AND** it SHALL surface a profile-mismatch error
- **AND** it SHALL NOT send capture, archive, purge, or task RPCs

#### Scenario: Development window identity

- **WHEN** the development profile is active
- **THEN** the window title and application name SHALL visibly identify the development build
- **AND** the settings page SHALL show the profile, data home, and workspace path

### Requirement: Profile-scoped keychain credentials

The desktop SHALL namespace cloud provider keychain entries by data profile so that development runs cannot read production credentials.

#### Scenario: Development keychain lookup

- **WHEN** the development profile reads or writes a cloud provider secret
- **THEN** it SHALL use a development-specific keychain service name
- **AND** it SHALL NOT read the production service entry

#### Scenario: Production keychain lookup

- **WHEN** the production profile reads a cloud provider secret
- **THEN** it SHALL use the production service name unchanged from the previous behavior
