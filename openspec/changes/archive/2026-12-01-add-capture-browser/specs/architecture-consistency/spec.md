## MODIFIED Requirements

### Requirement: Architecture documentation matches current implementation

Active architecture documentation SHALL describe the supported runtime surfaces: the Chrome extension using the WebSocket + HTTP dual-channel transport, and the desktop host using in-process IPC and the media protocol.

#### Scenario: Architecture documentation reviewed
- **WHEN** developers read `ARCHITECTURE.md`
- **THEN** it MUST identify WebSocket as the extension API/event channel and HTTP as the extension file/thumbnail delivery channel
- **AND** it MUST describe the desktop host's view model, capture host, shared session strategy, and media protocol
- **AND** it MUST NOT instruct users to install or register a Chrome Native Messaging Host for normal operation

#### Scenario: Desktop host documentation reviewed
- **WHEN** developers read the desktop host documentation
- **THEN** it MUST explain that the desktop host ports the extension capture logic to the Electron main process using `webContents.debugger`
- **AND** it MUST explain that the MV3 extension is not loaded into Electron
