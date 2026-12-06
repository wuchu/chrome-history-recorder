## MODIFIED Requirements

### Requirement: Profile-scoped runtime identity and storage

The desktop application SHALL resolve its data profile before Electron becomes ready and SHALL derive its runtime identity, storage, and transport configuration from that profile.

Before `app.whenReady()`:

- Electron `userData` SHALL be set to `<data-home>/<profile>/user-data`.
- The application name SHALL identify the development build (for example `Trove (Development)`) in the development profile.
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
