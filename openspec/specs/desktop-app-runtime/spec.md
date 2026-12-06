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

### Requirement: Task-scoped local vision service

The application SHALL treat the invoking automation task's local provider as the only vision backend for media classification and renaming. The application SHALL NOT require a running Ollama service, probe a vision service globally, discover vision models, or configure a vision model at the app level. Capture and chat SHALL continue to work when no local vision provider is reachable.

#### Scenario: Task vision provider unavailable

- **WHEN** the task's local vision provider is unreachable during media processing
- **THEN** that media item SHALL fail with an actionable reason
- **AND** capture and chat SHALL continue to work

#### Scenario: No global detection or model selection

- **WHEN** the app starts
- **THEN** it SHALL NOT probe a vision service or discover vision models
- **AND** no app-level vision model SHALL be selected or persisted

#### Scenario: Cloud provider remains rejected

- **WHEN** an automation task is bound to a non-loopback provider
- **THEN** media processing SHALL reject the task's vision target
- **AND** no media image SHALL leave the device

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

### Requirement: Diagnostics

The application SHALL provide user-visible diagnostics for backend health, capture failures, and agent failures.

#### Scenario: Capture failure
- **WHEN** a capture or agent operation fails
- **THEN** the application SHALL surface a readable error in the UI
- **AND** it SHALL write a diagnostic log without credentials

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

### Requirement: Window geometry persistence

The desktop application SHALL remember the main window's normal bounds, maximized state, and fullscreen state when the window closes and restore them on the next launch. The saved geometry SHALL live in a `window-state.json` file under the profile-scoped `userData` directory and SHALL be written atomically.

#### Scenario: Restore position and size after quit
- **WHEN** the user moves and resizes the main window and quits the application from normal state
- **THEN** the next launch SHALL create the main window at the saved position and size
- **AND** the window SHALL NOT be restored maximized or fullscreen

#### Scenario: Restore fullscreen state
- **WHEN** the user quits while the main window is in native fullscreen
- **THEN** the next launch SHALL open the window in fullscreen on the saved display
- **AND** leaving fullscreen SHALL reveal the saved normal bounds

#### Scenario: Restore maximized state
- **WHEN** the user quits while the main window is maximized
- **THEN** the next launch SHALL open the window maximized
- **AND** unmaximizing SHALL reveal the saved normal bounds

#### Scenario: Off-screen geometry fallback
- **WHEN** the saved rectangle no longer overlaps any connected display's work area (for example the display was removed or its resolution changed)
- **THEN** the application SHALL ignore the saved position and open the default 1280×860 window centered in the primary display's work area

#### Scenario: Unreadable or invalid state file
- **WHEN** `window-state.json` is missing, unparsable, or contains invalid geometry
- **THEN** the application SHALL fall back to the default window geometry
- **AND** it SHALL start without surfacing an error to the user

### Requirement: Flash-free window reveal

The main window SHALL be created hidden and SHALL become visible only after the trusted chrome view has painted its first frame, with a bounded timeout fallback so a load failure cannot leave the application invisible.

#### Scenario: Launch with a healthy chrome view

- **WHEN** the application finishes starting its backend and creates the main window
- **THEN** the window SHALL be created with `show: false`
- **AND** the remembered maximize and fullscreen state SHALL still be applied before reveal
- **AND** the window SHALL be shown only after the chrome view's first frame has been committed
- **AND** the user SHALL NOT see a transparent window without the title band, navigation rail, and Home toolbar

#### Scenario: Chrome view fails or stalls

- **WHEN** the chrome view does not report its first frame within the bounded timeout
- **THEN** the window SHALL still be revealed when the timeout elapses
- **AND** the content rectangle SHALL remain covered by the theme-colored backdrop rather than the desktop

#### Scenario: Re-show an existing window

- **WHEN** the user selects the tray's show item or activates the application while the window already exists
- **THEN** the window SHALL be focused and shown without recreating it or repeating the first-paint gate

#### Scenario: Restored fullscreen

- **WHEN** the remembered window state requests native fullscreen
- **THEN** the window SHALL enter fullscreen before the reveal
- **AND** the reveal SHALL NOT briefly show the windowed bounds first

