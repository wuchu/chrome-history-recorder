## MODIFIED Requirements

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
