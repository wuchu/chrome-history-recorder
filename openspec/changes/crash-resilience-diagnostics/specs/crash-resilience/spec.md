# Spec Delta

## Purpose

保证 Trove 桌面端在主进程、后端 utilityProcess 与渲染进程发生未捕获异常或崩溃时，
用户能收到可见提示、应用尽量保持可用，并且每次崩溃都留下可提交的脱敏结构化日志。

## ADDED Requirements

### Requirement: Main-process crash guard

The Electron main process SHALL register `uncaughtException` and `unhandledRejection` handlers that write a crash record to disk, present a user-visible error dialog with the stack available for copying, and keep the application running, except for fatal failures before the window exists or during shutdown.

#### Scenario: Unhandled rejection at runtime

- **GIVEN** the desktop application is running with a window
- **WHEN** a promise rejection escapes without a handler
- **THEN** the application SHALL write a crash record to the log directory
- **AND** it SHALL show an error dialog that lets the user copy the error details
- **AND** the application SHALL NOT terminate

#### Scenario: Repeated crashes are not spammed

- **WHEN** the same error source fires again within the dialog cool-down window
- **THEN** the application SHALL write each crash record
- **AND** it SHALL suppress a second error dialog while one is open or within the cool-down window

#### Scenario: Fatal startup failure

- **GIVEN** the failure happens before the main window is created
- **WHEN** the main process throws an uncaught exception
- **THEN** the application SHALL write the crash record
- **AND** it SHALL exit with a non-zero status instead of staying in a half-initialized state

### Requirement: Backend utility-process crash guard

The backend utility process SHALL register `uncaughtException` and `unhandledRejection` handlers that emit a structured crash record to its parent process, then exit so the supervisor can restart it.

#### Scenario: Backend throws an uncaught error

- **WHEN** the backend process hits an uncaught exception or unhandled rejection
- **THEN** it SHALL send a crash record (error name, message, stack, timestamp) to the parent process before exiting
- **AND** the parent SHALL receive it as a backend crash event rather than only an opaque exit code

#### Scenario: Backend dies without reporting

- **WHEN** the backend process exits unexpectedly without emitting a crash record (for example a native fault)
- **THEN** the supervisor SHALL still record the exit as a backend crash with the exit code

### Requirement: Crash log persistence

The application SHALL append structured crash records as line-delimited JSON under a `logs` directory inside the profile-scoped user data, each record carrying timestamp, application version, Electron/Node/Chromium versions, architecture, active profile, process role, error name, message, and stack. Log content SHALL pass through the existing diagnostic redaction so credentials never reach disk. Files SHALL rotate daily with a bounded retention.

#### Scenario: Crash record shape

- **WHEN** any registered crash handler captures an error
- **THEN** exactly one JSONL line SHALL be appended to the current day's crash log file
- **AND** the line SHALL contain the timestamp, versions, profile, process role, and stack fields

#### Scenario: Redaction before disk

- **GIVEN** an error message contains a cookie header or API token-like value
- **WHEN** the crash record is written
- **THEN** the credential value SHALL be replaced by a redaction marker

#### Scenario: Retention cap

- **WHEN** the number of retained crash log files exceeds the retention limit
- **THEN** the oldest files SHALL be deleted during rotation

### Requirement: Backend crash user notification

When the backend utility process crashes, the desktop application SHALL notify the renderer so the UI visibly reports the crash and the automatic restart in progress, and SHALL report a distinct state when the bounded restart limit is exhausted, offering a manual retry that resets the limit.

#### Scenario: Crash during automatic restart

- **WHEN** the backend emits a crash event and a restart is scheduled
- **THEN** the UI SHALL show that the backend has crashed and is restarting
- **AND** the notification SHALL disappear once the backend reconnects

#### Scenario: Restart limit exhausted

- **WHEN** the backend exceeds its bounded restart attempts
- **THEN** the UI SHALL show that automatic restart stopped
- **AND** it SHALL offer a manual restart action that resets the attempt budget

### Requirement: Renderer and GPU crash recovery bounds

The application SHALL log every renderer `render-process-gone` and child-process `child-process-gone` event and keep its automatic recovery, but it SHALL stop auto-reloading a view that crashes repeatedly within a short window and show a persistent error state instead, and it SHALL alert the user once per cooldown window when the GPU process keeps crashing.

#### Scenario: Repeated renderer crash loop

- **WHEN** the same view loses its renderer more than the allowed times within the crash window
- **THEN** the application SHALL stop automatic reload of that view
- **AND** it SHALL keep a visible error state with the crash reason

#### Scenario: Repeated GPU process crash

- **WHEN** a GPU child process crashes
- **THEN** the application SHALL write a crash record
- **AND** when GPU crashes recur within the cooldown window it SHALL show the relaunch suggestion alert at most once
