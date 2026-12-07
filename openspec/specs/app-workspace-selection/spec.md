# App Workspace Selection

## Purpose

Define how the app resolves, reports, persists, validates, and switches the VFS workspace path, including the precedence of startup sources, launcher configuration persistence, workspace RPCs, restart semantics, and fail-fast behavior when the configured workspace is unavailable.

## Requirements

### Requirement: Workspace path resolution order

The app SHALL resolve its workspace path in a fixed precedence order and SHALL report which source produced the resolved path.

The precedence order is: `--workspace` / `-w`, then `VFS_WORKSPACE`, then the profile launcher configuration (`<data-home>/<profile>/launcher.json`), then the profile default `<data-home>/<profile>/workspace`.

Every resolved path SHALL pass the profile workspace admission rules before use, regardless of which source produced it.

#### Scenario: No custom configuration
- **WHEN** the app starts without `--workspace` / `-w`, without `VFS_WORKSPACE`, and without a launcher configuration
- **THEN** the app SHALL use `<data-home>/<profile>/workspace`
- **AND** it SHALL report the source as `default`

#### Scenario: Launcher configuration supplies the path
- **WHEN** the app starts without `--workspace` / `-w` and without `VFS_WORKSPACE`, and the profile launcher configuration contains `workspacePath`
- **THEN** the app SHALL use the configured absolute path
- **AND** it SHALL report the source as `config`

#### Scenario: CLI argument overrides launcher configuration
- **WHEN** the app starts with `--workspace /cli/path` and the launcher configuration contains a different path
- **THEN** the app SHALL use `/cli/path` if it passes profile admission
- **AND** it SHALL report the source as `cli`
- **AND** it SHALL leave the launcher configuration unchanged

#### Scenario: Environment variable overrides launcher configuration
- **WHEN** the app starts with `VFS_WORKSPACE=/env/path`, no CLI argument, and a launcher configuration with a different path
- **THEN** the app SHALL use `/env/path` if it passes profile admission
- **AND** it SHALL report the source as `env`

#### Scenario: Development override is refused
- **WHEN** a development profile resolves `--workspace` or `VFS_WORKSPACE` to a path outside `<data-home>/development` or to a production-marked workspace
- **THEN** startup SHALL fail with a profile-mismatch error
- **AND** the app SHALL NOT fall back to the development default

#### Scenario: Leading tilde is expanded
- **WHEN** a CLI argument, environment value, or launcher configuration value begins with `~`
- **THEN** the app SHALL expand it to the user's home directory before use

### Requirement: Launcher configuration persistence

The app SHALL persist a custom workspace path in a profile-scoped launcher configuration file located outside any workspace.

#### Scenario: Profile-scoped location
- **WHEN** the app reads or writes the launcher configuration
- **THEN** it SHALL use `<data-home>/<profile>/launcher.json` on every platform
- **AND** it SHALL create the file with owner-only permissions

#### Scenario: Configuration format
- **WHEN** the app writes the launcher configuration
- **THEN** the file SHALL contain a `version` field set to `1`
- **AND** it SHALL contain the custom path in `workspacePath`
- **AND** it SHALL contain the owning `profile`
- **AND** it SHALL NOT contain AI, capture, or task configuration

#### Scenario: Atomic write
- **WHEN** the app saves a new workspace path
- **THEN** it SHALL write a temporary file and atomically replace the launcher configuration
- **AND** a crash mid-write SHALL NOT leave a partially written configuration

#### Scenario: Unreadable configuration
- **WHEN** the launcher configuration is missing, malformed, or unreadable
- **THEN** the app SHALL log a warning, treat the workspace as unconfigured, and continue with the next precedence source
- **AND** it SHALL NOT fail startup because of the configuration file

#### Scenario: Configuration does not live in the workspace
- **WHEN** the app persists the workspace path
- **THEN** it SHALL NOT write the path to `workspace/config.json`

#### Scenario: Legacy launcher file is not read
- **WHEN** the app starts in any profile and only the legacy platform launcher file exists
- **THEN** the app SHALL NOT read it at runtime
- **AND** it SHALL use the profile default until `data:migrate` has written the new launcher configuration

### Requirement: Workspace path query API

The app SHALL expose the workspace path state through the existing `getWorkspaceConfig` RPC with resolution and profile metadata.

#### Scenario: Return current path and metadata
- **WHEN** the desktop console calls `getWorkspaceConfig`
- **THEN** the app SHALL return `path`, `defaultPath`, `source`, `profile`, and `dataHomePath`
- **AND** `path` SHALL equal the workspace used by the running process

#### Scenario: Report a pending path
- **WHEN** the launcher configuration contains a path different from the running workspace and the source is `config` or `default`
- **THEN** the response SHALL include `pendingPath` equal to the configured path
- **AND** the response SHALL continue to report the running `path` separately

#### Scenario: No pending path under override
- **WHEN** the source is `cli` or `env`
- **THEN** the response SHALL NOT include `pendingPath`
- **AND** the launcher configuration value SHALL NOT take effect on the next restart

#### Scenario: Pending path reflects external edits
- **WHEN** the launcher configuration file is edited outside the app
- **THEN** a subsequent `getWorkspaceConfig` call SHALL reflect the new `pendingPath`
- **AND** the app SHALL NOT require a file watcher for this behavior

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

### Requirement: Workspace change requires restart

A saved workspace path SHALL take effect only when the app process restarts.

#### Scenario: Running process keeps the old workspace
- **WHEN** a valid path is saved while the app is running
- **THEN** the app SHALL keep writing captures, metadata, and thumbnails to the current workspace
- **AND** it SHALL NOT tear down or rebuild storage, transport, or scheduler components

#### Scenario: New path applies after restart
- **WHEN** the app restarts after a path is saved
- **THEN** the new path SHALL be resolved by the precedence rules
- **AND** the app SHALL open or initialize the workspace at that path
- **AND** `pendingPath` SHALL no longer be reported

### Requirement: Workspace data is never moved or deleted

Changing the workspace path SHALL leave the previous workspace's data untouched.

#### Scenario: Previous workspace remains intact
- **WHEN** a new workspace path takes effect
- **THEN** the previous workspace's `vfs.db`, `blobs/`, `thumbnails/`, and `config.json` SHALL remain in place
- **AND** the app SHALL NOT copy, move, or delete them

#### Scenario: Workspace-scoped configuration follows the workspace
- **WHEN** the app opens an empty new workspace
- **THEN** it SHALL use default application configuration, including paused classification
- **AND** when it later opens the previous workspace, that workspace's `config.json` SHALL apply again

### Requirement: Startup fails fast when the configured workspace is unavailable

The app SHALL refuse to start when a configured workspace cannot be used, instead of falling back to another location or profile.

#### Scenario: Configured workspace is unusable
- **WHEN** the app starts and the resolved workspace cannot be validated or opened, or fails profile admission
- **THEN** the app SHALL print the resolved path, the failure reason, the resolution source, the profile, and the launcher configuration path
- **AND** it SHALL exit with a non-zero status
- **AND** it SHALL NOT start the WebSocket or HTTP servers

#### Scenario: Recovery guidance
- **WHEN** the app exits because the configured workspace is unavailable
- **THEN** the error output SHALL describe how to recover by making the path available, using `--workspace` to override within the profile rules, or removing the path from the launcher configuration to return to the profile default

#### Scenario: No automatic fallback
- **WHEN** a configured workspace is unavailable or rejected by profile admission
- **THEN** the app SHALL NOT fall back to another workspace, the legacy `~/.vfs-workspace`, or another profile's default

#### Scenario: Default workspace is created normally
- **WHEN** the resolved source is `default` and the profile default directory does not exist
- **THEN** the app SHALL create the profile default workspace and start normally
