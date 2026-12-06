# Spec: Architecture Consistency

## Purpose

Ensures active project documentation, setup assets, package metadata, and tests describe and validate the currently supported desktop architecture rather than removed surfaces.
## Requirements
### Requirement: Active setup artifacts match supported transport

The repository SHALL only expose active setup scripts and templates for the currently supported desktop transport.

#### Scenario: Native Messaging setup artifacts removed

- **WHEN** developers inspect active setup scripts and VFS Service templates after this change
- **THEN** they MUST NOT find scripts or manifest templates that register `com.chromehistoryrecorder.vfs` as a Chrome Native Messaging Host

### Requirement: Active metadata describes WebSocket and HTTP service
Package metadata for the VFS Service SHALL describe the service as the current WebSocket + HTTP local service rather than as a Chrome Native Messaging Host.

#### Scenario: VFS package metadata reviewed
- **WHEN** developers inspect `packages/vfs-service/package.json`
- **THEN** the package description and keywords MUST NOT present Native Messaging as the active VFS Service transport

### Requirement: Tests validate only supported active transports
The VFS Service test suite SHALL only include tests that can run against source modules and transports supported by the current architecture.

#### Scenario: VFS tests run after cleanup
- **WHEN** developers run the VFS Service test suite with a non-watch command
- **THEN** the suite MUST NOT fail because a test imports deleted Native Messaging modules
- **AND** supported VFS API, dispatcher, WebSocket, HTTP, storage, and integration behavior MUST remain covered by runnable tests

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

### Requirement: Historical planning records remain intact
Historical OpenSpec change records SHALL remain available to explain prior Native Messaging decisions and the later WebSocket migration.

#### Scenario: Historical context needed
- **WHEN** developers investigate why Native Messaging existed previously
- **THEN** they MUST be able to use existing OpenSpec change records rather than active setup scripts or current architecture docs as the historical source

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

### Requirement: Workspace dependency manifests list only imported packages

Package manifests SHALL declare dependencies that the package itself imports or runs. Renderer-only libraries SHALL live in `packages/ui` rather than in the Electron host package.

#### Scenario: Desktop host manifest excludes renderer-only dependencies

- **WHEN** developers inspect `packages/desktop/package.json`
- **THEN** `antd`, `@ant-design/x`, `react`, `react-dom`, `vite`, and `@vitejs/plugin-react` do not appear in its `dependencies` or `devDependencies`
- **AND** `packages/ui/package.json` still declares the renderer libraries it imports
- **AND** `pnpm build` and `pnpm test` succeed after the manifest change

### Requirement: Superseded modules and experiment code are removed

Dead modules, compatibility shims with no production importer, dead exported constants, and the completed spike experiments SHALL be removed rather than kept in the tree. Exported declarations that are used only within their defining module SHALL NOT carry an `export` keyword; the declared public entry surfaces (`packages/vfs/src/lib.ts`, `packages/desktop/src/ipc/contract.ts`, and package `index.ts` files) are exempt.

#### Scenario: Dead and superseded source files are absent

- **WHEN** developers inspect `packages/ui/src/components` and `packages/ui/src/console`
- **THEN** `AppTooltip.tsx`, `PageBits.tsx`, and `console/theme-mode.ts` do not exist
- **AND** the console runtime test imports theme helpers from `src/theme/mode.ts`
- **AND** `packages/app/src/event-coalescer.ts` and its test file do not exist

#### Scenario: Dead exported constants are absent

- **WHEN** developers inspect `packages/desktop/src/window/layout.ts` and `packages/ui/src/theme/mode.ts`
- **THEN** `CHAT_WIDTH`, `SIDEBAR_WIDTH`, and `CONSOLE_THEME_KEY` are not exported
- **AND** `pnpm build` reports no missing imports

#### Scenario: Module-local helpers are not exported

- **WHEN** developers scan `packages/*/src` for declarations whose only references are inside their own file
- **THEN** those declarations do not carry an `export` keyword
- **AND** the public entry surfaces (`vfs/src/lib.ts`, `desktop/src/ipc/contract.ts`, package `index.ts` files) are unchanged

#### Scenario: Spike experiments are removed with their instructions

- **WHEN** developers inspect `packages/desktop`
- **THEN** no `spike/` directory exists
- **AND** `packages/desktop/package.json` defines no `spike:*` scripts
- **AND** `packages/desktop/README.md` contains no instructions to run those scripts

### Requirement: Active guidance and ignore rules match the repository

Repository guidance and ignore metadata SHALL reference only directories and packages that exist in the current workspace.

#### Scenario: Agent guidance points at the active skill directory

- **WHEN** developers read `AGENTS.md`
- **THEN** its skill references point at `.qoder/skills/`
- **AND** only one agent command/skill directory (`.qoder/`) is tracked by git

#### Scenario: Ignore rules reference current packages

- **WHEN** developers read `.gitignore`
- **THEN** it contains no ignore entry for a package that no longer exists (such as `packages/proxy/`)
- **AND** it covers the untracked native addon build tree, package `dist` trees, and the removed spike tree

