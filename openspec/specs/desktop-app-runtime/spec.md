# desktop-app-runtime Specification

## Purpose
TBD - created by archiving change add-capture-browser. Update Purpose after archive.
## Requirements
### Requirement: Single-step launch

The desktop application SHALL start its embedded backend and capture services automatically so that the user does not need a terminal, a separate service, or manual startup.

#### Scenario: Launch after install
- **WHEN** the user launches the application after installation
- **THEN** the application SHALL start its backend automatically
- **AND** the user SHALL be able to browse and capture without starting another process

#### Scenario: No separate service UI
- **WHEN** the application is running
- **THEN** the user SHALL NOT be required to open a terminal or manage a local server

### Requirement: Embedded backend lifecycle

The application SHALL manage the backend process lifecycle, including startup, graceful shutdown, crash recovery, and avoiding orphaned listeners.

#### Scenario: Start the backend
- **WHEN** the application starts
- **THEN** it SHALL start the backend before accepting capture requests

#### Scenario: Quit the application
- **WHEN** the user quits the application
- **THEN** the application SHALL stop the backend gracefully
- **AND** it SHALL NOT leave a listening process behind

#### Scenario: Backend crashes
- **WHEN** the backend exits unexpectedly
- **THEN** the application SHALL surface the failure
- **AND** it SHALL attempt a bounded restart

### Requirement: Media protocol

The application SHALL serve stored media and thumbnails through an internal application protocol that supports range requests, conditional requests, and HEAD.

#### Scenario: Load an image or video
- **WHEN** the application UI loads a media URL through the application protocol
- **THEN** the protocol handler SHALL stream the file from the workspace
- **AND** it SHALL support range requests for video seeking

#### Scenario: Conditional request
- **WHEN** a client sends a conditional request with a matching ETag
- **THEN** the protocol handler SHALL return a not-modified response

### Requirement: Workspace compatibility

The desktop application SHALL use the existing workspace model and launcher configuration so that existing media libraries remain usable without migration.

#### Scenario: Open an existing workspace
- **WHEN** the user points the application at an existing workspace containing `vfs.db`
- **THEN** the application SHALL open it
- **AND** it SHALL NOT require a data migration

#### Scenario: Invalid workspace path
- **WHEN** the configured workspace path is unavailable or invalid
- **THEN** the application SHALL report the reason
- **AND** it SHALL NOT silently fall back to a different workspace

### Requirement: Ollama external dependency

The application SHALL treat Ollama as an external optional dependency, detect its availability, and allow the user to configure a model.

#### Scenario: Ollama available
- **WHEN** Ollama is reachable
- **THEN** the application SHALL show its status and allow model selection

#### Scenario: Ollama unavailable
- **WHEN** Ollama is not reachable
- **THEN** the application SHALL show a status message
- **AND** capture and archive SHALL continue to work

### Requirement: Packaging and update

The application SHALL be distributed as a signed and notarized macOS application and SHALL support automatic updates.

#### Scenario: Install on macOS
- **WHEN** the user installs the application
- **THEN** macOS SHALL accept the signed, notarized package without manual security bypass

#### Scenario: Update available
- **WHEN** a new version is available
- **THEN** the application SHALL offer or apply the update according to the configured policy

#### Scenario: Launch at login
- **WHEN** the user enables launch at login
- **THEN** the application SHALL start in the background at login
- **AND** the user SHALL be able to open the window from the menu bar

### Requirement: Diagnostics

The application SHALL provide user-visible diagnostics for backend health, capture failures, and agent failures.

#### Scenario: Capture failure
- **WHEN** a capture or agent operation fails
- **THEN** the application SHALL surface a readable error in the UI
- **AND** it SHALL write a diagnostic log without credentials

