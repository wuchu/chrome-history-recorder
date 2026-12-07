## MODIFIED Requirements

### Requirement: Workspace path update API

The app SHALL expose a `setWorkspacePath` RPC that validates and persists a new workspace path without changing the running workspace. A failure SHALL carry a machine-readable reason code and interpolation parameters in addition to a human-readable message.

#### Scenario: Save a valid path

- **WHEN** the desktop console calls `setWorkspacePath` with a path that passes validation
- **THEN** the app SHALL atomically persist the path to the launcher configuration
- **AND** it SHALL return `{ success: true, restartRequired: true, pendingPath }`
- **AND** the running workspace SHALL remain unchanged

#### Scenario: Reject an invalid path

- **WHEN** the desktop console calls `setWorkspacePath` with a path that fails validation
- **THEN** the app SHALL return a failure with a specific reason
- **AND** it SHALL NOT modify the launcher configuration

#### Scenario: Failure carries a reason code

- **WHEN** `setWorkspacePath` fails
- **THEN** the result SHALL include a stable code from the validation rule that rejected the path, such as `invalid-path`, `forbidden-path`, `volume-missing`, `not-a-directory`, `parent-missing`, `not-a-workspace`, `not-writable`, or `profile-mismatch`
- **AND** it SHALL include the values needed to render that reason, such as the volume, parent directory, or database path
- **AND** it SHALL still include a readable message for logs and non-renderer consumers

#### Scenario: Console localizes the reason

- **WHEN** the settings surface displays a rejected workspace path
- **THEN** it SHALL render catalog text selected by the returned code and active interface language
- **AND** it SHALL interpolate the returned parameters into that text

#### Scenario: Reject updates under CLI or environment override

- **WHEN** the running app resolved its workspace from `--workspace` or `VFS_WORKSPACE`
- **THEN** `setWorkspacePath` SHALL reject the update and explain that startup configuration takes precedence

### Requirement: Workspace target validation

The app SHALL validate a candidate workspace path before saving and again before using it at startup. Validation SHALL include the profile admission rules (marker compatibility plus profile containment), and each rejection SHALL be identified by a stable code rather than by prose.

#### Scenario: Require an absolute path

- **WHEN** the candidate path is relative after tilde expansion
- **THEN** validation SHALL fail with the `invalid-path` code

#### Scenario: Reject dangerous locations

- **WHEN** the candidate path is the filesystem root, the user's home directory, the data home root, the current workspace, or any path inside the current workspace
- **THEN** validation SHALL fail with the `forbidden-path` code

#### Scenario: Require an existing writable parent

- **WHEN** the candidate path does not exist and its parent directory is missing or not writable
- **THEN** validation SHALL fail with the `parent-missing` or `not-writable` code
- **AND** the app SHALL NOT recursively create missing parent directories

#### Scenario: Reject unmounted external volumes

- **WHEN** the candidate path is under `/Volumes/<name>` and `/Volumes/<name>` does not exist
- **THEN** validation SHALL fail with the `volume-missing` code and the volume name as a parameter

#### Scenario: Reject a non-directory target

- **WHEN** the candidate path exists and is not a directory
- **THEN** validation SHALL fail with the `not-a-directory` code

#### Scenario: Accept a new empty directory

- **WHEN** the candidate path does not exist, or exists as a directory containing only `.DS_Store`
- **THEN** validation SHALL pass
- **AND** the workspace SHALL be initialized with default configuration on the next start

#### Scenario: Accept an existing production workspace

- **WHEN** the candidate directory contains `vfs.db` and its marker is `production` or absent
- **THEN** validation SHALL pass for the production profile
- **AND** the app SHALL adopt the existing workspace and its `config.json` on the next start

#### Scenario: Development candidate outside the subtree

- **WHEN** the development profile validates a candidate outside `<data-home>/development`
- **THEN** validation SHALL fail with the profile containment code

#### Scenario: Production external workspace remains allowed

- **WHEN** the production profile validates a mounted external directory containing `vfs.db`
- **THEN** validation SHALL pass
- **AND** the workspace SHALL be admitted as production

#### Scenario: Marker mismatch

- **WHEN** a production profile validates a workspace marked `development` or `test`, or a development profile validates a workspace marked `production`
- **THEN** validation SHALL fail with the `profile-mismatch` code

#### Scenario: Reject a non-empty non-workspace directory

- **WHEN** the candidate directory is non-empty, contains no `vfs.db`, and contains entries other than `.DS_Store`
- **THEN** validation SHALL fail and SHALL NOT write any workspace files into that directory

#### Scenario: Revalidate at startup

- **WHEN** the app starts with a configured workspace path
- **THEN** it SHALL repeat the validation and profile admission
- **AND** a workspace that became unavailable after saving SHALL NOT be opened or replaced silently
