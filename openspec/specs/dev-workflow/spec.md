# dev-workflow Specification

## Purpose
Development command surface: the full-stack `pnpm dev` workflow, single backend ownership, debug opt-in, and retired commands.
## Requirements
### Requirement: Unified development command

The repository SHALL provide `pnpm dev` as the full-stack development entry point. Running it from the repository root SHALL prepare the development profile, build the app backend, start the UI dev server, and launch Electron.

#### Scenario: Full stack starts from one command

- **WHEN** a developer runs `pnpm dev` from the repository root
- **THEN** the development profile is prepared and the app backend is built
- **AND** the UI dev server and Electron start
- **AND** no browser extension build or separate Chrome instance is launched

#### Scenario: Shared development profile

- **WHEN** the full-stack command starts its child processes
- **THEN** every child runs with `BMR_PROFILE=development`

### Requirement: Debug instrumentation is off by default

The default development command SHALL start Electron without the main-process inspector and without a renderer remote-debugging port. A separate opt-in command SHALL enable those debug endpoints.

#### Scenario: Default dev run has no debug ports

- **WHEN** a developer runs `pnpm dev`
- **THEN** Electron starts without `--inspect` and without `--remote-debugging-port`
- **AND** ports 9229 and 9444 are not opened by the dev stack

#### Scenario: Opt-in debug command

- **WHEN** a developer runs `pnpm dev:debug`
- **THEN** the same full stack starts
- **AND** the Electron main process listens on inspector port 9229
- **AND** renderer targets are reachable through remote-debugging port 9444

### Requirement: Retired development commands are absent

The repository SHALL NOT expose the standalone app command, the no-browser development mode, or any extension build command.

#### Scenario: Retired commands are not defined

- **WHEN** a developer inspects the root and workspace package scripts
- **THEN** `dev:extension-app`, `dev:no-browser`, and the `NO_BROWSER` build mode are absent
- **AND** `dev:extension`, `build:extension`, and `zip` are absent
- **AND** no development script starts a standalone app backend

#### Scenario: Capability spec is retired

- **WHEN** developers inspect active capabilities
- **THEN** the `dev-no-browser-mode` capability is no longer present

### Requirement: Focused development commands remain explicit

The repository SHALL keep focused commands that do not start the full stack, and their limitations SHALL be documented.

#### Scenario: Desktop-only command

- **WHEN** a developer runs `pnpm dev:desktop:ui`
- **THEN** the UI dev server and Electron start
- **AND** no separate browser is launched

#### Scenario: Backend-only commands

- **WHEN** a developer runs `pnpm dev:app` or `pnpm dev:vfs`
- **THEN** only that backend package starts
- **AND** the documentation warns that running it beside the desktop creates a second workspace writer

### Requirement: Development documentation and hints match the command surface

Active documentation and developer-facing error hints SHALL reference only the supported development commands and SHALL describe `pnpm dev` as the desktop development workflow.

#### Scenario: Command references reviewed

- **WHEN** developers read `README.md`, `AGENTS.md`, or `ARCHITECTURE.md`
- **THEN** they SHALL NOT find instructions to run `dev:extension-app`, `dev:no-browser`, or `dev:extension`
- **AND** they SHALL find `pnpm dev` described as the desktop development workflow

#### Scenario: Runtime hints reviewed

- **WHEN** `dev:seed` or the data migration tooling refuses to run because a development backend is active
- **THEN** the error hint references the development desktop instance rather than `pnpm dev:extension-app`

### Requirement: Single backend owner

The full-stack development command SHALL NOT start a standalone app backend. Electron main SHALL remain the only process that starts `BackendManager` and owns the workspace.

#### Scenario: No standalone app process

- **WHEN** `pnpm dev` is running
- **THEN** no standalone `app` process listens on the standalone development ports 9765/9766

#### Scenario: One workspace writer

- **WHEN** media is saved during `pnpm dev`
- **THEN** the write is performed by the Electron-hosted backend
- **AND** no other process writes the development workspace

