# Spec: Architecture Consistency

## Purpose

Ensures active project documentation, setup assets, package metadata, and tests describe and validate the currently supported WebSocket + HTTP architecture rather than removed transports.
## Requirements
### Requirement: Active setup artifacts match supported transport
The repository SHALL only expose active setup scripts and templates for the currently supported Extension-to-VFS transport.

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

Active architecture documentation SHALL describe the supported runtime surfaces: the Chrome extension using the WebSocket + HTTP dual-channel transport, the desktop host using in-process IPC and the media protocol, and the `ui` workspace package that owns all desktop UI documents and builds them for the Electron host.

#### Scenario: Architecture documentation reviewed
- **WHEN** developers read `ARCHITECTURE.md`
- **THEN** it MUST identify WebSocket as the extension API/event channel and HTTP as the extension file/thumbnail delivery channel
- **AND** it MUST describe the desktop host's view model, capture host, shared session strategy, and media protocol
- **AND** it MUST identify `packages/ui` as the sole home of desktop UI HTML, React/TypeScript code, components, and styles
- **AND** it MUST describe the UI build outputs consumed by the desktop host
- **AND** it MUST describe the desktop console (media library, tags, tasks, settings) as implemented in `packages/ui` and loaded only from the `ui` build
- **AND** it MUST NOT describe the extension Options bundle, the `options://` protocol, or a `chrome.*` shim as the desktop settings implementation
- **AND** it MUST NOT instruct users to install or register a Chrome Native Messaging Host for normal operation

#### Scenario: Desktop host documentation reviewed
- **WHEN** developers read the desktop host documentation
- **THEN** it MUST explain that the desktop host ports the extension capture logic to the Electron main process using `webContents.debugger`
- **AND** it MUST explain that the MV3 extension is not loaded into Electron
- **AND** it MUST explain that the desktop host does not consume the extension build for its user interface

#### Scenario: Package layout documentation reviewed
- **WHEN** developers read the repository package documentation
- **THEN** it MUST list the `ui` package alongside `vfs`, `ai`, `app`, `desktop`, and `extension`
- **AND** it MUST state that Electron preload implementations and main-process orchestration remain in `packages/desktop`
- **AND** it MUST state that `ui` and `extension` do not import each other's code and each owns its own console implementation

### Requirement: Historical planning records remain intact
Historical OpenSpec change records SHALL remain available to explain prior Native Messaging decisions and the later WebSocket migration.

#### Scenario: Historical context needed
- **WHEN** developers investigate why Native Messaging existed previously
- **THEN** they MUST be able to use existing OpenSpec change records rather than active setup scripts or current architecture docs as the historical source

