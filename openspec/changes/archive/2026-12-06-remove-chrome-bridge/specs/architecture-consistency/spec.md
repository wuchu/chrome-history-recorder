## MODIFIED Requirements

### Requirement: Active setup artifacts match supported transport

The repository SHALL only expose active setup scripts and templates for the currently supported desktop transport.

#### Scenario: Native Messaging setup artifacts removed

- **WHEN** developers inspect active setup scripts and VFS Service templates after this change
- **THEN** they MUST NOT find scripts or manifest templates that register `com.chromehistoryrecorder.vfs` as a Chrome Native Messaging Host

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
- **THEN** it MUST list the `ui` package alongside `vfs`, `ai`, `app`, and `desktop`
- **AND** it MUST state that Electron preload implementations and main-process orchestration remain in `packages/desktop`
- **AND** it MUST state that `ui` owns the desktop console implementation
