# Data Profile Isolation

## Purpose

Define workspace profile markers, profile-based workspace admission, transport profile declarations, development archive confinement, and profile-scoped credentials and identity.

## Requirements

### Requirement: Workspace profile marker

Every workspace SHALL carry a profile marker file `.workspace-profile.json` at its root recording `{ "profile": "<kind>", "createdAt": "<ISO-8601>" }`. The marker SHALL be written when a workspace is initialized and SHALL travel with the workspace when it is copied or moved.

A workspace without a marker SHALL be treated as `production` (legacy workspace). The production profile MAY adopt an unmarked workspace by writing a `production` marker.

#### Scenario: New workspace marker

- **WHEN** a workspace is initialized in any profile
- **THEN** `.workspace-profile.json` SHALL be written with the matching profile kind
- **AND** the marker SHALL be written before the workspace is reported as ready

#### Scenario: Legacy workspace adoption

- **WHEN** the production profile opens a workspace that has no marker
- **THEN** it SHALL treat the workspace as production
- **AND** it SHALL write a `production` marker

#### Scenario: Marker travels with a copied workspace

- **WHEN** a workspace directory is copied or moved
- **THEN** its marker SHALL remain inside the workspace
- **AND** the copied workspace SHALL keep admitting only the same profile

### Requirement: Profile-based workspace admission

The system SHALL refuse to open a workspace whose marker or location contradicts the running profile. The admission matrix SHALL be:

| Running profile | Workspace marker | Additional requirement | Allowed |
| --- | --- | --- | --- |
| production | production or none | none | yes |
| production | development or test | none | no |
| development | development | workspace under `<data-home>/development` | yes |
| development | production or none or test | any | no |
| test | test | workspace under the OS temporary directory | yes |
| test | any other | any | no |

A refused workspace SHALL fail startup; the process SHALL NOT fall back to another workspace, another profile, or a copy operation.

#### Scenario: Development refuses the real workspace

- **WHEN** a development process resolves a workspace located at `~/.vfs-workspace`
- **THEN** the open SHALL fail with a profile-mismatch error
- **AND** no capture, classification, archive, purge, or migration operation SHALL run

#### Scenario: Development refuses a production marker

- **WHEN** a development process resolves a workspace inside the development subtree whose marker is `production`
- **THEN** the open SHALL fail
- **AND** the error SHALL include the workspace path and both profiles

#### Scenario: Production refuses a development workspace

- **WHEN** a production process resolves a workspace whose marker is `development` or `test`
- **THEN** the open SHALL fail

#### Scenario: Production external workspace

- **WHEN** a production process resolves an unmarked legacy workspace on an external volume
- **THEN** the open SHALL succeed
- **AND** the workspace SHALL be adopted as production
- **AND** the development profile SHALL still be unable to open it

#### Scenario: No fallback on refusal

- **WHEN** workspace admission fails for any reason
- **THEN** the process SHALL exit with a non-zero status
- **AND** it SHALL NOT start transport servers or schedulers

### Requirement: Transport profile declaration

The backend SHALL expose its profile on both transports and SHALL reject clients that declare a different profile. Default ports SHALL be derived from the profile and from the product face:

| Face | Production | Development |
| --- | --- | --- |
| Desktop embedded backend (WS / HTTP) | 18765 / 18766 | 18775 / 18776 |
| Standalone app (WS / HTTP) | 8765 / 8766 | 9765 / 9766 |

WebSocket clients SHALL declare their profile in the connection URL (`?profile=<kind>`). A missing, malformed, or mismatched declaration SHALL cause the server to close the connection with code `4403` and a reason naming both profiles, before any RPC is served. The WebSocket connection confirmation and `vfs:connected` event SHALL include `profile` and `workspacePath`.

HTTP `POST /upload` SHALL require an `X-BMR-Profile` header matching the server profile; a mismatch SHALL be rejected with `403` and no file SHALL be stored. `GET /health` SHALL report the server profile.

#### Scenario: WebSocket profile match

- **WHEN** a development client connects to a development backend
- **THEN** the connection SHALL be accepted
- **AND** the connection confirmation SHALL include `profile: "development"` and the workspace path

#### Scenario: Development client against production backend

- **WHEN** a development client connects to a production backend, or vice versa
- **THEN** the server SHALL close the connection with code `4403`
- **AND** the client SHALL show a profile-mismatch error
- **AND** the client SHALL NOT retry against the same endpoint automatically

#### Scenario: Missing client profile

- **WHEN** a WebSocket client connects without a `profile` query parameter
- **THEN** the server SHALL close the connection with code `4403`

#### Scenario: Rejected upload

- **WHEN** an upload declares a profile different from the server profile
- **THEN** the server SHALL respond `403`
- **AND** no temporary file, blob, or metadata row SHALL be created

#### Scenario: Health reports profile

- **WHEN** a client requests `GET /health`
- **THEN** the response SHALL include the server profile and workspace path

### Requirement: Development archive confinement

In the development profile, the media archive target SHALL be fixed to `<data-home>/development/archive`. A configured target outside that directory SHALL be ignored and SHALL surface a status error instead of writing files.

#### Scenario: Configured target outside development

- **WHEN** the development workspace configuration names a target such as a NAS mount
- **THEN** the archive runner SHALL NOT write to that target
- **AND** the task console SHALL show a configuration error explaining the development confinement

#### Scenario: Development archive destination

- **WHEN** archiving is enabled in the development profile
- **THEN** copies SHALL be written only below `<data-home>/development/archive`

#### Scenario: Production archive unchanged

- **WHEN** the production profile archives to a mounted SMB directory
- **THEN** the existing mounted-local-directory rules SHALL apply unchanged

### Requirement: Profile-scoped credentials and identity

Cloud provider keychain entries SHALL be namespaced per profile so a development run cannot read production credentials. The desktop SHALL show its profile in the window identity and settings.

#### Scenario: Keychain namespace

- **WHEN** the desktop stores or reads a cloud provider secret
- **THEN** the keychain service name SHALL include the profile
- **AND** development SHALL NOT read the production service name

#### Scenario: Development identity

- **WHEN** the desktop runs the development profile
- **THEN** the window title and application name SHALL identify the development build
- **AND** the settings page SHALL display the profile, data home, and workspace path

#### Scenario: Startup banner

- **WHEN** any backend starts
- **THEN** its startup log SHALL include the profile, data home, workspace path, and transport ports
