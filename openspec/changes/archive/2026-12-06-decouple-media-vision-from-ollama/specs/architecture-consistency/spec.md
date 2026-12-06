## MODIFIED Requirements

### Requirement: Architecture documentation matches current implementation

Active architecture documentation SHALL describe the supported runtime surfaces: the Electron desktop host using in-process IPC and the media protocol, and the `ui` workspace package that owns all desktop UI documents and builds them for the Electron host.

#### Scenario: Architecture documentation reviewed

- **WHEN** developers read `ARCHITECTURE.md`
- **THEN** it MUST describe the desktop host's view model, capture host, shared session strategy, and media protocol
- **AND** it MUST identify `packages/ui` as the sole home of desktop UI HTML, React/TypeScript code, components, and styles
- **AND** it MUST describe the UI build outputs consumed by the desktop host
- **AND** it MUST describe the desktop console (media library, tags, tasks, settings) as implemented in `packages/ui` and loaded only from the `ui` build
- **AND** it MUST NOT describe a Chrome extension, a CDP bridge, the Options bundle, the `options://` protocol, or a `chrome.*` shim as an active surface
- **AND** it MUST NOT instruct users to install an extension or register a Chrome Native Messaging Host for normal operation

#### Scenario: Desktop host documentation reviewed

- **WHEN** developers read the desktop host documentation
- **THEN** it MUST explain that the desktop host performs capture in the Electron main process using `webContents.debugger`
- **AND** it MUST explain that no browser extension or MV3 service worker participates in capture
- **AND** it MUST explain that the desktop host does not depend on an extension build

#### Scenario: Package layout documentation reviewed

- **WHEN** developers read the repository package documentation
- **THEN** it MUST list the `ui` package alongside `vfs`, `app`, and `desktop`
- **AND** it MUST state that the app owns the media vision module and that no separate `ai` package exists
- **AND** it MUST state that Electron preload implementations and main-process orchestration remain in `packages/desktop`
- **AND** it MUST state that `ui` owns the desktop console implementation

### Requirement: Generated build outputs are not tracked

Version control SHALL track source and build configuration only, not generated native or JavaScript build output. Native addon compilation products and package `dist/` trees SHALL be regenerable from the documented `pnpm build` / `pnpm build:native` commands and SHALL NOT appear in `git ls-files`.

#### Scenario: Native addon build tree is untracked

- **WHEN** developers run `git ls-files packages/desktop/native`
- **THEN** the output contains `binding.gyp` and the addon source only
- **AND** it does not contain `build/Makefile`, `build/config.gypi`, `*.o`, or `*.node` artifacts

#### Scenario: Package dist trees are untracked

- **WHEN** developers run `git ls-files 'packages/*/dist/**'`
- **THEN** the output is empty
- **AND** `pnpm build` recreates the `vfs` and `app` `dist` trees used by the desktop host

#### Scenario: Rebuilding leaves the working tree clean

- **WHEN** a developer runs `pnpm build` in a clean checkout on macOS
- **THEN** `git status` does not list generated binaries or `dist` files as modified or untracked
