## 1. Spikes and baseline

- [x] 1.1 Run `pnpm test` from the repo root and record the baseline pass/fail state before any change
- [x] 1.2 Spike: verify whether an attached `chrome.debugger` session keeps an MV3 service worker alive across idle periods; record the result and the resulting reconnect expectation
- [x] 1.3 Spike: verify `chrome.debugger` support for `Network.enable`, `Network.getResponseBody`, `Network.streamResourceContent`, and `scripting.executeScript` in the MAIN world; record which body path is available
- [x] 1.4 If `streamResourceContent` is unavailable, confirm the fallback (whole-body `getResponseBody` plus page-context Range fetch) and note it in `design.md`

## 2. Context menu removal

- [x] 2.1 Remove the one-shot context-menu module, its background listeners, and the one-shot feedback module
- [x] 2.2 Remove `contextMenus` from the extension manifest and delete the related tests
- [x] 2.3 Verify `pnpm --filter extension compile`, `pnpm build`, and the extension test suite still pass

## 3. Bridge protocol and desktop host

- [x] 3.1 Add a profile-scoped `bridge` port to the `vfs` desktop port set (production 18768, development/test 18778) with tests
- [x] 3.2 Define the desktop bridge protocol module: request/response envelopes, event envelopes, structured error codes, stream ids, and binary frame encode/decode helpers
- [x] 3.3 Implement `ChromeBridgeHost` with 127.0.0.1 binding, Origin allowlist, single active connection, version handshake, and connection state events
- [x] 3.4 Implement request correlation with timeouts, body-stream flow-control windows, and redacted diagnostic logging
- [x] 3.5 Add unit tests for origin rejection, connection replacement, handshake mismatch, correlation, timeout, and disconnect state
- [x] 3.6 Start and stop the host in `main.ts`; expose bridge state over IPC and the preload bridge types
- [x] 3.7 Add the settings Chrome bridge card showing listening state, port, profile, connected Chrome version, and last error
- [x] 3.8 Verify the host binds loopback only and rejects a page-origin WebSocket attempt

## 4. Extension bridge worker

- [x] 4.1 Add bridge protocol types and profile/port constants to the extension shared module
- [x] 4.2 Implement the WebSocket client in the service worker with bounded exponential backoff and handshake
- [x] 4.3 Implement `tabs.list` and `tabs.activate` handlers
- [x] 4.4 Implement `debugger.attach`, `debugger.detach`, `cdp.send`, and per-session `events.subscribe` with session-scoped event filtering
- [x] 4.5 Implement `page.eval` through `scripting.executeScript` in the MAIN world for blob, data, and Range fetches
- [x] 4.6 Implement `body.open` streaming with binary frames, ack window, chunk-size limit, and per-body size limit
- [x] 4.7 Emit detach events on tab close and map attach failures (DevTools open, restricted page) to structured errors
- [x] 4.8 Add unit tests for worker request handlers and event filtering with mocked Chrome APIs
- [x] 4.9 Add the read-only popup (connection state, port/profile, Chrome version, captured tab) and connected/disconnected badge
- [x] 4.10 Verify popup and desktop card agree on connection state across connect, desktop quit, and reconnect

## 5. Capture target seam

- [x] 5.1 Extract `DebuggerChannel` and `PageFetcher` interfaces and wrap the local `WebContents` implementation without behavior change
- [x] 5.2 Refactor `PageSession` and `CaptureService.start()` to accept a `CaptureTarget`; keep local capture behavior identical
- [x] 5.3 Add a remote target registry keyed by `connectionId:tabId` with label, page URL, and availability
- [x] 5.4 Extend the capture session snapshot with target kind, target id, and label; update desktop and UI types
- [x] 5.5 Add tests proving local capture sessions still pass and target identity is reported

## 6. Chrome capture: images, scan, and save

- [x] 6.1 Implement the remote `DebuggerChannel` over bridge requests and forwarded events
- [x] 6.2 Implement the remote `PageFetcher` over `page.eval` for HTTP(S), data, blob, and Range fetching
- [x] 6.3 Route remote image responses through body streams into `VfsCaptureSink` with existing dedupe and eligibility rules
- [x] 6.4 Add the capture panel target picker: local tab vs connected Chrome tabs, with disabled disconnected state and target labels
- [x] 6.5 Extend `captureScan` and `captureSaveCandidates` to accept a Chrome target and run scan/save through the bridge
- [x] 6.6 Map bridge error codes (`disconnected`, `debugger-unavailable`, `restricted-page`, `too-large`, `timeout`) to actionable UI messages
- [x] 6.7 Manual check with a temporary `BMR_HOME` development profile: capture images from a Chrome tab and confirm the library shows them once

## 7. Video parity and host-driven configuration

- [x] 7.1 Implement desktop consumption of binary body streams into `capture-temp/` with ack-based backpressure and cleanup
- [x] 7.2 Implement remote `re-download` mode through body streams and verify parity with local re-download
- [x] 7.3 Implement remote `buffer-only` mode: byte-count ledger from forwarded events plus bridge Range gap fill
- [x] 7.4 Pair and mux separate remote audio/video tracks with the desktop muxer; verify playable output
- [x] 7.5 Wire `videoCaptureModeByHost`, default mode, `enabledVideoTypes`, `captureVideos`, and size limits into `CaptureService` with session-override precedence
- [x] 7.6 Add tests for per-host mode selection, session override, enabled-type filtering, and limit skips
- [x] 7.7 Manual end-to-end: capture an image page, a progressive video, and a separate-track video from Chrome; confirm one backend writer and correct counters

## 8. Tools and policy

- [x] 8.1 Implement `chrome_tabs_list`, `chrome_tab_activate`, `chrome_capture_start`, `chrome_capture_stop`, `chrome_scan_page`, and `chrome_save_media` handlers over the bridge host
- [x] 8.2 Register a `chrome` tool category in the catalog with stable order; add the names to the agent surface and write-tool classification
- [x] 8.3 Confirm low-level primitives are not registered and direct calls are rejected by the tool guard
- [x] 8.4 Add tests for catalog uniqueness, disabled-tool filtering, primitive rejection, disconnected errors, and shared session rules
- [x] 8.5 Verify the tools settings page renders the new category and toggles persist
- [x] 8.6 Manual copilot check: `chrome_tabs_list` and `chrome_capture_start` execute through approval and produce a session

## 9. Removal and retirement

- [x] 9.1 Delete the extension Options entrypoint and its components, hooks, and styles
- [x] 9.2 Delete the extension Side Panel entrypoint and its components, hooks, and styles
- [x] 9.3 Delete the extension media-browser component library and its tests
- [x] 9.4 Delete the background capture pipeline, video assembly/download/probe, page scan, one-shot capture, session store, config mirror, VFS WebSocket/HTTP clients, and offscreen document
- [x] 9.5 Trim the manifest to `debugger`, `scripting`, and `<all_urls>`; bump the extension version and rewrite the extension README around the bridge
- [x] 9.6 Delete retired spec folders: `extension-classify-controls`, `extension-file-manager`, `extension-options-config`, `options-console`, `options-media-library`, `side-panel-media-browser`, `devtools-media-grid`, `icon-action-buttons`, `simplified-devtools-config`, `image-capture-extension`, `one-shot-media-capture`, `i18n-support`, `message-protocol-unification`, `websocket-client`, `native-messaging-client`, and `direct-video-download`
- [x] 9.7 Update `ARCHITECTURE.md`, `packages/desktop/EXTENSION-RETIREMENT.md`, and the root `README.md` to describe the bridge-only extension
- [x] 9.8 Remove obsolete extension tests and keep bridge/popup tests
- [x] 9.9 Verify `pnpm build`, `pnpm zip`, `pnpm test`, and `pnpm lint` pass after deletion

## 10. Verification and closeout

- [x] 10.1 Run the manual matrix: connect, reconnect, popup status, tab list, image capture, re-download video, buffer-only video, mux, scan/save, disconnect mid-capture, DevTools conflict, app quit
- [x] 10.2 Confirm from logs that the extension never connects to the app backend and that only Electron writes the workspace
- [x] 10.3 Confirm profile isolation: a development extension cannot connect to a production bridge, and test mode uses an ephemeral bridge port
- [x] 10.4 Resolve the design's open questions and record the answers in `design.md` if behavior changed
- [x] 10.5 Run `openspec validate replace-extension-with-chrome-bridge`
