# Spec Delta

## MODIFIED Requirements

### Requirement: Diagnostics

The application SHALL provide user-visible diagnostics for backend health, capture failures, and agent failures. The diagnostics section SHALL also report the application version, Electron/Node/Chromium versions and architecture, the active data profile, the data-home and workspace paths, and the most recent crash/error log entries, and SHALL provide actions to copy a redacted diagnostic report and to open the log directory.

#### Scenario: Capture failure

- **WHEN** a capture or agent operation fails
- **THEN** the application SHALL surface a readable error in the UI
- **AND** it SHALL write a diagnostic log without credentials

#### Scenario: Diagnostics panel contents

- **WHEN** the user opens the diagnostics section of settings
- **THEN** the panel SHALL show the application version, Electron/Node/Chromium versions, architecture, active profile, data-home path, and workspace path
- **AND** it SHALL show the most recent crash/error entries recorded by the application

#### Scenario: Copy diagnostics report

- **WHEN** the user activates the copy-diagnostics action
- **THEN** the clipboard SHALL receive a plain-text report containing the panel fields and the recent crash entries
- **AND** the report SHALL NOT contain credentials, cookies, tokens, or user media file contents

#### Scenario: Open log directory

- **WHEN** the user activates the open-log-directory action
- **THEN** the system file manager SHALL reveal the profile-scoped log directory
