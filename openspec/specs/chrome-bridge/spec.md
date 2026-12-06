# chrome-bridge Specification

## Purpose
Loopback-only CDP bridge between the desktop application and the minimal Chrome extension service worker: connection lifecycle, tab attach, metadata event forwarding, and binary body streaming.

## Requirements
### Requirement: Loopback bridge endpoint

The desktop application SHALL host a WebSocket bridge in its main process, bound to `127.0.0.1` only, on the profile-scoped bridge port (production `18768`, development and test `18778`, overridable by `CAPTURE_BRIDGE_PORT`). The host SHALL refuse any connection whose `Origin` header is not `chrome-extension://<id>` for an extension id registered for the same build profile.

#### Scenario: Bridge starts with the app

- **WHEN** the desktop application finishes startup
- **THEN** the bridge SHALL listen on `127.0.0.1` at the profile's bridge port
- **AND** the settings surface SHALL show the bridge as listening

#### Scenario: Reject non-extension origins

- **WHEN** a connection request arrives without a `chrome-extension://` origin, or with an extension id not registered for the profile
- **THEN** the bridge SHALL reject the upgrade
- **AND** it SHALL NOT expose any CDP capability to that client

#### Scenario: Reject cross-profile extensions

- **WHEN** a development-profile extension connects to the production-profile bridge port or vice versa
- **THEN** the connection SHALL NOT be established
- **AND** the popup SHALL report that no matching desktop profile is running

#### Scenario: Bind loopback only

- **WHEN** the bridge listens
- **THEN** it SHALL accept connections only from loopback addresses
- **AND** it SHALL NOT listen on a LAN interface

### Requirement: Single active bridge connection

The bridge host SHALL accept at most one active extension connection per profile. A new connection SHALL close the previous one, and connection state SHALL be broadcast to every desktop UI surface and to the extension popup.

#### Scenario: Replacement connection

- **WHEN** a second extension connection arrives while one is active
- **THEN** the host SHALL close the previous connection
- **AND** the new connection SHALL become the active one

#### Scenario: State broadcast

- **WHEN** the connection opens or closes
- **THEN** the desktop SHALL broadcast the new bridge state
- **AND** the extension popup and the desktop bridge card SHALL reflect it

#### Scenario: Disconnect clears remote capability

- **WHEN** the active connection closes
- **THEN** the host SHALL mark every remote target unavailable
- **AND** new remote capture requests SHALL fail with a disconnected error until a client reconnects

### Requirement: Bridge handshake and status

The extension service worker SHALL open the bridge connection on startup and after disconnect with bounded exponential backoff. The handshake SHALL exchange protocol version, Chrome version, and build profile, and SHALL fail closed on a protocol-version mismatch.

#### Scenario: Successful handshake

- **WHEN** the extension worker connects with a supported protocol version
- **THEN** the host SHALL reply with its build profile and negotiated limits
- **AND** both sides SHALL treat the bridge as connected

#### Scenario: Protocol mismatch

- **WHEN** the extension reports a protocol version the host does not support
- **THEN** the host SHALL close the connection with a version error
- **AND** the popup SHALL show an incompatible-version message instead of retrying indefinitely

#### Scenario: Automatic reconnect

- **WHEN** the desktop bridge is unreachable at worker startup or after a disconnect
- **THEN** the worker SHALL retry with bounded exponential backoff
- **AND** the badge SHALL show the disconnected state between attempts

### Requirement: Minimal extension surface

The extension SHALL consist of the bridge service worker and a read-only status popup. It SHALL request only `debugger` and `scripting` permissions plus `<all_urls>` host permissions, SHALL NOT connect to the VFS backend, and SHALL NOT provide options, side panel, media library, context menu, downloads, offscreen document, or configuration mirroring.

#### Scenario: Manifest surface

- **WHEN** the extension manifest is generated
- **THEN** it SHALL declare `debugger`, `scripting`, and `<all_urls>`
- **AND** it SHALL NOT declare `sidePanel`, `contextMenus`, `downloads`, `offscreen`, `declarativeNetRequest`, or `storage`

#### Scenario: No backend connection

- **WHEN** the extension service worker runs
- **THEN** it SHALL NOT open a WebSocket or HTTP connection to the app backend
- **AND** all captured bytes SHALL reach storage only through the desktop bridge

#### Scenario: Read-only popup

- **WHEN** the user opens the popup
- **THEN** it SHALL show bridge connection state, desktop port and profile, Chrome version, and the tab currently captured by the desktop
- **AND** it SHALL NOT expose capture, library, or settings controls

#### Scenario: Context menu removed

- **WHEN** the user right-clicks an image or video in Chrome
- **THEN** the extension SHALL NOT add a save-to-library item
- **AND** one-shot saving SHALL be available only through desktop scanning of a Chrome target

### Requirement: CDP command surface

The bridge SHALL expose a fixed request set to the host: `tabs.list`, `tabs.activate`, `debugger.attach`, `debugger.detach`, `events.subscribe`, `cdp.send`, `page.eval`, and `body.open`. Commands outside this set SHALL be rejected with `unknown-method`. One debugger session SHALL exist per attached tab, and a repeated attach for the same tab SHALL return the existing session.

#### Scenario: List and activate tabs

- **WHEN** the host requests `tabs.list`
- **THEN** the bridge SHALL return id, title, URL, window id, and active state for normal browser tabs

#### Scenario: Attach once per tab

- **WHEN** the host attaches to a tab that already has a bridge debugger session
- **THEN** the bridge SHALL return the existing session
- **AND** it SHALL NOT attempt a second attach

#### Scenario: Attach blocked by DevTools

- **WHEN** the target tab already has user DevTools attached
- **THEN** attach SHALL fail with a `debugger-unavailable` error
- **AND** the error message SHALL tell the user to close DevTools for that tab

#### Scenario: Tab closed while attached

- **WHEN** an attached tab is closed
- **THEN** the bridge SHALL emit a detach event for that session
- **AND** subsequent commands for the session SHALL fail with `detached`

#### Scenario: Unsupported request

- **WHEN** the host sends a method outside the fixed request set
- **THEN** the bridge SHALL respond with `unknown-method`
- **AND** it SHALL NOT execute anything

### Requirement: Metadata event forwarding

The bridge SHALL forward only metadata CDP events for subscribed sessions: `Network.responseReceived`, `Network.dataReceived` (byte counts only), `Network.loadingFinished`, and `Network.loadingFailed`. It SHALL NOT forward response bodies inside events, and it SHALL stop forwarding when a session detaches or a subscription is removed.

#### Scenario: Response metadata

- **WHEN** an attached tab receives a network response
- **THEN** the bridge SHALL forward URL, status, MIME type, headers, content length, and content range
- **AND** it SHALL forward the request id that scopes later body requests

#### Scenario: Byte-count event without payload

- **WHEN** CDP emits `Network.dataReceived` for a subscribed session
- **THEN** the bridge SHALL forward the request id and byte count only
- **AND** the event SHALL NOT contain response data

#### Scenario: Completion and failure

- **WHEN** a request finishes or fails
- **THEN** the bridge SHALL forward `loadingFinished` or `loadingFailed` with the request id
- **AND** failure SHALL include the CDP error text when available

#### Scenario: Detach stops events

- **WHEN** a session detaches or a subscription is removed
- **THEN** the bridge SHALL stop forwarding that session's events

### Requirement: Binary body streaming

The host SHALL request response bytes through `body.open`, which SHALL support whole-response mode and explicit byte-range mode. Body payloads SHALL be sent as binary frames carrying a stream id, flags, and raw bytes; the bridge SHALL support acknowledgement-based flow control and SHALL stream to the host without buffering the whole resource in the worker.

#### Scenario: Whole-response body

- **WHEN** the host opens a body in response mode for a completed image request
- **THEN** the bridge SHALL return size and MIME type
- **AND** it SHALL send the bytes as ordered binary chunks terminated by an end frame

#### Scenario: Range body

- **WHEN** the host opens a body in range mode with inclusive byte ranges
- **THEN** the bridge SHALL resolve each range with a page-context fetch carrying page credentials
- **AND** signed URLs SHALL work without re-authentication

#### Scenario: Flow control

- **WHEN** the host has not acknowledged earlier chunks
- **THEN** the bridge SHALL pause sending once the outstanding window is exceeded
- **AND** it SHALL resume after an acknowledgement

#### Scenario: Oversized body

- **WHEN** a requested body exceeds the negotiated per-body limit
- **THEN** the bridge SHALL fail the stream with `too-large`
- **AND** it SHALL send no partial payload beyond the limit

#### Scenario: Revoked blob

- **WHEN** a body source is a `blob:` URL whose object was revoked or expired
- **THEN** the bridge SHALL fail the stream with a readable error
- **AND** the desktop SHALL record the failure in the capture session

### Requirement: Bridge request correlation and errors

Bridge requests and responses SHALL be correlated by a monotonically increasing id. Every failure SHALL use a structured code, and the host SHALL surface actionable messages for `disconnected`, `detached`, `debugger-unavailable`, `restricted-page`, `timeout`, `too-large`, `unsupported-command`, and `unknown-method`.

#### Scenario: Correlated response

- **WHEN** the host sends request 12 and the bridge later sends the response
- **THEN** the response SHALL carry id 12
- **AND** responses SHALL NOT be matched by arrival order alone

#### Scenario: Timeout

- **WHEN** a bridge request receives no response within the host timeout
- **THEN** the host SHALL fail the request with `timeout`
- **AND** it SHALL end any capture session that depends on it with an error reason

### Requirement: Bridge observability

The bridge SHALL report connection transitions, request failures, and session attach/detach to the desktop diagnostics log with redacted URLs, and SHALL expose current state to the settings surface.

#### Scenario: Connection logged

- **WHEN** the extension connects or disconnects
- **THEN** the desktop SHALL write a redacted diagnostic entry with the profile and extension id
- **AND** the settings bridge card SHALL reflect the state

#### Scenario: Failure logged

- **WHEN** a bridge request fails with a structured code
- **THEN** the desktop SHALL log the code and method
- **AND** it SHALL NOT log response bytes or full page URLs containing query credentials
