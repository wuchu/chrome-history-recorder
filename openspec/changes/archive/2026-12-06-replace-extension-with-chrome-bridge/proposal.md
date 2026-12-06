## Why

The Chrome extension has grown into a second product surface: Options console, Side Panel cockpit, media-library components, config mirror, queue controls, and its own capture pipeline — roughly 19k lines that duplicate capabilities the desktop app already ships. The only capability the desktop cannot replace is attaching CDP to the user's real Chrome tabs, where their cookies, logins, and extensions live.

Turning the extension into a thin local CDP bridge lets the desktop own capture, UI, storage, and AI while Chrome remains the one browser the desktop cannot be. It also removes a structural risk: the extension currently runs (or connects to) a second backend against the same workspace, so two writers can race on one SQLite database.

## What Changes

- Add a loopback WebSocket **Chrome bridge**: a desktop main-process bridge host plus an extension service-worker client. Bound to `127.0.0.1`, Origin-checked, no pairing token (accepted local-machine trust), text control frames plus binary body frames.
- Reduce the extension to `debugger` + `scripting` + `<all_urls>` with a minimal read-only status popup. **BREAKING** Remove the Options console, Side Panel cockpit, media-browser UI, context menu, offscreen downloader, capture pipeline, config mirror, and every VFS backend client from the extension; the extension no longer connects to the app backend at all.
- Teach the desktop capture host to capture **remote Chrome targets**: introduce `DebuggerChannel` and `PageFetcher` seams so the existing session, ledger, gap-fill, mux, and ingest logic runs against either an Electron `WebContents` or a bridged Chrome tab. Capture bytes are uploaded only by Electron.
- Surface the bridge as desktop tools: a new `chrome` tool category (`chrome_tabs_list`, `chrome_tab_activate`, `chrome_capture_start`, `chrome_capture_stop`, `chrome_scan_page`, `chrome_save_media`) with read/write classification. Low-level CDP send, page eval, and page fetch stay internal to the capture engine and are never exposed as agent tools.
- **BREAKING** End a remote capture session when the bridge disconnects, the target tab closes, or the user attaches DevTools to the same tab; report the reason in the session.
- Wire the existing capture settings (per-host video mode, enabled video types, size limits) into `CaptureService` for both local and remote targets, so settings-driven capture matches what the settings UI already edits.
- Retire extension-only specs and documentation: delete the Options/Side Panel/media-browser/capture-extension capability specs and update the extension retirement note to describe the bridge's retained purpose.

## Capabilities

### New Capabilities

- `chrome-bridge`: the loopback WS contract between the desktop host and the extension bridge — connection lifecycle and status, Origin/loopback security model, CDP command surface, metadata event forwarding, binary body streaming, popup/badge behavior, and the extension's minimal permission surface.

### Modified Capabilities

- `desktop-capture-host`: add remote Chrome targets as a first-class capture target with the same eligibility, session, mux, and ingest behavior as local views, plus disconnect-driven session end.
- `capture-session`: session identity extends from a single browser tab to a capture target (`local` view or `chrome` device+tab), and the snapshot exposes the target label.
- `desktop-tool-catalog`: the preset catalog gains the Chrome 桥 category and its tools; ordering and per-tool enable state cover the new entries.

Retired capability specs (folders removed during implementation, not delta-modified because the capability ceases to exist): `extension-classify-controls`, `extension-file-manager`, `extension-options-config`, `options-console`, `options-media-library`, `side-panel-media-browser`, `devtools-media-grid`, `icon-action-buttons`, `simplified-devtools-config`, `image-capture-extension`, `one-shot-media-capture`, `i18n-support`, `message-protocol-unification`, `websocket-client`, `native-messaging-client`, and `direct-video-download`.

## Impact

- `packages/extension`: retains only the bridge service worker, a status popup, and shared profile/port constants; deletes Options, Side Panel, media-browser, background capture/assembly/download/one-shot modules, offscreen document, and the VFS WebSocket/HTTP clients. Manifest drops `sidePanel`, `contextMenus`, `downloads`, `offscreen`, `declarativeNetRequest`, and `storage`.
- `packages/desktop`: new bridge host and protocol module; capture target abstraction (`CaptureTarget`, `DebuggerChannel`, `PageFetcher`); remote target registry and session wiring; bridge status in settings; new tool manifests/handlers and policy classification; capture settings consumption.
- `packages/ui`: CapturePanel gains a target picker (本机标签 / Chrome 标签) and remote session status; settings gains a Chrome bridge card; tools page shows the new category.
- `packages/vfs`: profile-scoped bridge port added to the desktop port set (production 18768, development/test 18778); no data-model change.
- Docs/specs: `ARCHITECTURE.md`, `packages/desktop/EXTENSION-RETIREMENT.md`, `packages/extension/README.md`, and the retired spec folders above.
- Users: browser-only library/settings access moves to the desktop app; the extension keeps working only as a bridge while the desktop app runs.
