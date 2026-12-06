## Context

The repository ships two product surfaces over shared `vfs` / `ai` / `app`: the Electron **Capture Browser** (current product) and the **Chrome extension** (retained compatibility surface). The desktop already owns a browser shell, capture host, media library, tags, automations, settings, AI processing, and backend lifecycle. The extension still carries its own Options console, Side Panel cockpit, media-browser component library, capture pipeline, config mirror, and VFS clients — about 19k lines that duplicate desktop behavior.

What the desktop cannot do is attach CDP to the user's daily Chrome tab, where their cookies, logins, and extensions live. That is the extension's only durable value. Meanwhile, two backend writers can target the same profile workspace (desktop 18765 vs standalone 8765), which is a latent data-integrity risk whenever both run.

This change replaces the extension product surface with a loopback CDP bridge that the desktop consumes, and makes Chrome tabs a first-class capture target inside the desktop capture host.

## Goals / Non-Goals

**Goals:**

- One bridge protocol between the desktop main process and a minimal extension service worker.
- Capture remote Chrome tabs with the existing desktop session, ledger, gap-fill, mux, and ingest logic.
- Expose bridge capabilities as desktop agent tools under a `chrome` category, behind the existing policy and approval flow.
- Make Electron the only process that talks to the app backend; the extension never opens the workspace.
- Delete the duplicated extension UI and capture pipeline, leaving a bridge service worker plus a read-only status popup.
- Make capture settings (per-host mode, enabled types, size limits) drive `CaptureService` for local and remote targets.

**Non-Goals:**

- Pairing tokens, multi-user authentication, or remote-machine bridges; loopback-only is accepted.
- Native messaging (installers, registry entries, host manifests).
- DRM/EME media capture, which neither surface can do.
- Importing Chrome profile data, cookies, or history into the desktop app.
- Retiring the extension package entirely; the bridge stays.
- Full CDP access for the agent; low-level primitives remain internal.

## Decisions

### D1: Bridge host lives in the desktop main process on a profile-scoped loopback port

A dedicated WebSocket server in the main process, bound to `127.0.0.1`, production port `18768` and development/test `18778` (overridable via `CAPTURE_BRIDGE_PORT`, `0` for ephemeral test ports). Managed by a `ChromeBridgeHost` module with connection state events broadcast to UI.

Why not relay through the backend WebSocket: the backend is a utility process that owns data and scheduling, not window/CDP control; coupling the bridge to its lifecycle would make capture depend on backend readiness and would leak a device-control channel into the data-plane protocol. Why not native messaging: it requires installer registration, host manifests, and per-platform setup for no functional gain when the extension and app run on the same machine.

`packages/vfs` gains `bridge` in the desktop `DefaultPorts` so profile isolation and tests have one source of truth; the extension keeps its own baked profile map because it cannot import Node code.

### D2: Loopback + Origin allowlist, no token

The host accepts a WebSocket only when the request originates from `http://127.0.0.1`/`localhost` and carries `Origin: chrome-extension://<id>` for a known development or production extension id. One active connection per profile: a new connection closes the previous one. Both the extension popup and the desktop UI show connected/disconnected state.

Alternatives: a pairing token (better against other local processes, rejected as unnecessary friction for a single-user machine) and per-connection approval dialogs (noisy for a long-lived connection). Accepted residual risk: any local process can forge the Origin header and drive CDP; this is explicitly in scope of the local-trust model.

### D3: Metadata events plus on-demand body streams; binary frames for payloads

CDP event forwarding carries only small JSON:

- `Network.responseReceived` — url, status, mimeType, headers, contentLength, range
- `Network.dataReceived` — `requestId`, `dataLength` (byte counts only, no payload)
- `Network.loadingFinished` / `Network.loadingFailed` — identifiers and error text

Byte-count events let the desktop ledger track observed coverage without relaying media. When bytes are needed, the host opens a body stream:

```
text   {"t":"req","id":41,"method":"body.open","params":{"sessionId":"s1","requestId":"r9","mode":"response"}}
text   {"t":"res","id":41,"ok":true,"result":{"streamId":7,"size":1834288,"mimeType":"image/jpeg"}}
binary [4B streamId=7][1B flags=1 start][0B payload]
binary [4B streamId=7][1B flags=2 chunk][262144B payload]
binary [4B streamId=7][1B flags=4 end][0B payload]
```

`mode: "response"` uses `Network.getResponseBody`; `mode: "ranges"` passes inclusive ranges and the extension resolves them with a page-context Range fetch (signed URLs, page credentials). Chunks are 256 KiB; every 4 MiB the host sends `body.ack` with the bytes received so the extension can throttle (`bufferedAmount` is not a reliable cross-process signal). Bodies stream to a desktop temp file (`capture-temp/`), so memory does not scale with video size. All payloads are binary frames; no base64 on the bridge.

Why not relay `Network.dataReceived` payloads: it doubles the media path through a service worker and forces base64 or binary relay for data the desktop can request once, on demand.

### D4: `CaptureTarget` abstraction with `DebuggerChannel` and `PageFetcher` seams

`CaptureService.start()` currently takes a `WebContents`. It becomes target-based:

```
CaptureTarget {
  kind: 'local' | 'chrome'
  label: string                 // tab title or "Chrome · <profile label>"
  url: string
  channel: DebuggerChannel      // attach / detach / send / on('message') / on('detach')
  fetcher: PageFetcher          // fetch(url, {headers}) / evalInPage(code, args)
}
```

Local adapters wrap `webContents.debugger` and `webContents.session.fetch` / `executeJavaScript`. Remote adapters wrap bridge requests: `debugger.attach`, `cdp.send`, `page.eval`, and body streams. `PageSession` keeps its state machine, filters, ledger, and completion rules unchanged; only transport moves behind the seams.

The alternative — reimplementing capture logic in the extension and just remote-controlling it — preserves duplicate pipelines and keeps the extension heavy, which is the opposite of the goal.

### D5: Extension surface is a service worker plus a read-only popup

Manifest: `debugger`, `scripting`, `host_permissions: <all_urls>`. No `storage` (status lives in the worker), no `sidePanel`, `contextMenus`, `downloads`, `offscreen`, or `declarativeNetRequest`. The popup displays connection state, host port/profile, Chrome version, and whether the desktop is capturing a tab. It performs no actions; reconnection is automatic with backoff, and the badge shows connected (green dot) vs disconnected.

The service worker owns one bridge connection and executes allowlisted requests: `tabs.list`, `tabs.activate`, `debugger.attach`, `debugger.detach`, `cdp.send`, `events.subscribe`, `page.eval`, `body.open`. Attaching keeps the tab's existing session; detaching on tab close emits `evt detach`.

### D6: Remote session semantics

One active capture session globally, as today. For a Chrome target:

- Session starts on `chrome_capture_start` or the capture panel's start action with a Chrome target selected.
- Bridge disconnect, tab close, or a non-normal debugger detach ends the session with `error` and a reason; no background reattach in v1.
- The user opening DevTools on the same tab makes attach/keep-alive fail; the error is surfaced as `debugger-unavailable` with an actionable message.
- Closing the desktop capture panel does not stop capture; closing the desktop app stops it.
- The Chrome infobar ("正在调试此浏览器") is unavoidable and documented in the extension README and bridge card.

### D7: Tools expose high-level actions only

The `chrome` tool category contains `chrome_tabs_list` and `chrome_tab_activate` (read), and `chrome_capture_start`, `chrome_capture_stop`, `chrome_scan_page`, `chrome_save_media` (write). `cdp.send`, `page.eval`, and `body.open` are internal bridge methods used by the capture engine and are not registered as agent tools, preserving the value of the policy surface and the read/write split.

Tool handlers call the same `ChromeBridgeHost` APIs the capture panel uses, so agent and user paths share session rules. New names join `AGENT_TOOL_SURFACE_NAMES`; policy classification, disabled-tool filtering, and approval behavior follow existing rules.

### D8: Config-driven capture for both target kinds

`CaptureService` consumes the existing config fields backing the settings page: `videoCaptureModeByHost`, `enabledVideoTypes`, size limits, and `captureVideos`. Precedence: an explicit session-level mode chosen in the capture panel overrides the host-derived default; otherwise the per-host map, then the global default. This closes the current gap where the settings UI edits values the capture host ignores, and makes Chrome capture behave like the extension did.

### D9: Electron is the only backend writer

Remote bytes return to the desktop and go through `VfsCaptureSink` (hash dedupe, `file:captured` events, AI/archive hooks). The extension deletes `vfs-ws-client`, `file-manager`, `http-upload`, and offscreen downloader, so it can no longer start or connect to a backend. The shared workspace therefore has exactly one writer per profile.

### D10: Retire obsolete specs and documents

Capabilities that cease to exist are deleted as spec folders during implementation (OpenSpec has no capability-removal delta): `extension-classify-controls`, `extension-file-manager`, `extension-options-config`, `options-console`, `options-media-library`, `side-panel-media-browser`, `devtools-media-grid`, `image-capture-extension`, `one-shot-media-capture`, `i18n-support`, `message-protocol-unification`, `websocket-client`, `native-messaging-client`, `direct-video-download`. Specs that still describe behavior now implemented by the desktop host (`video-capture`, `buffered-video-assembly`, `media-library-export`, `virtual-masonry-grid`) stay as contracts. `EXTENSION-RETIREMENT.md` is rewritten around the bridge's retained purpose.

## Risks / Trade-offs

- **MV3 worker suspension drops the bridge mid-capture** → first spike verifies whether an attached debugger keeps the worker alive; if not, capture is bounded by the suspension window and the UI surfaces a disconnect error. Idle (non-capturing) connections reconnect with backoff.
- **Local-process spoofing of the bridge** → accepted under loopback trust; bind 127.0.0.1, Origin allowlist, single connection, visible connection state.
- **Large media over WS** → metadata-only events, binary chunks, ack-based flow control, temp-file streaming; hard caps mirror the 512 MB capture limit.
- **CDP command availability differences** (`Network.streamResourceContent`, `getResponseBody` edge cases) → spike the command set; fall back to Range fetch via `page.eval`.
- **DevTools conflict on the same tab** → explicit error code and message; user detaches DevTools and retries.
- **Browser-only users lose library/settings** → extension popup states that these live in the desktop app; release notes and the retirement doc describe the migration.
- **Two Chrome profiles connect at once** → connections are keyed independently; `tabId` is scoped by connection id (`connectionId:tabId`), so remote targets never collide.
- **Phase 4 deletions are hard to roll back** → keep phases independently shippable; delete the extension pipeline only after desktop parity is verified on the same sites (image capture, re-download, buffer-only, separate-track mux).

## Migration Plan

1. Phase 0 — remove the extension context menu and one-shot feedback (independent).
2. Phase 1 — bridge host, extension worker, popup, `tabs.list/activate`, settings bridge card, tool-category placeholder.
3. Phase 2 — target seam (`DebuggerChannel` / `PageFetcher`), Chrome target picker, image capture, scan/save.
4. Phase 3 — binary body streams, video re-download/buffer-only/gap-fill/mux, config-driven capture parity.
5. Phase 4 — delete Options/Side Panel/media-browser/background pipeline/VFS clients/offscreen; delete retired specs; rewrite docs; trim manifest; bump extension version.

Rollback: Phases 1–3 are additive and gated by explicit target selection; the current extension build remains installable until Phase 4. Phase 4 is a deletion release; the bridge-only build should ship after desktop parity checks and a deprecation note.

## Spike Results

- **Worker lifetime (1.2)**: An attached `chrome.debugger` session does not guarantee the MV3 service worker stays alive; Chrome still applies the ~30s idle timer and may suspend the worker mid-capture. The bridge therefore sends a 20s keepalive, reconnects with 500ms→10s backoff when the socket drops, and ends an active remote capture with a `disconnected` reason instead of silently reattaching.
- **Body path (1.3/1.4)**: `Network.enable`, `Network.getResponseBody`, and `scripting.executeScript` in the MAIN world are the supported path. `Network.streamResourceContent` is not relied on. `body.open` uses whole-body `getResponseBody`, and gap fill / credential-bound reads use page-context Range fetch through `page.eval`; both return binary frames to the desktop.
- The extension manifest keeps `debugger` + `scripting`; `scripting.executeScript` is only used for page-context eval and Range requests.

## Open Questions (resolved)

- Popup reconnect: read-only, automatic backoff plus the connected/disconnected badge; no manual reconnect button.
- `chrome_*` tools: part of the preset tool set for all agent runs, enabled by default, subject to existing approval/policy rules.
- Starting capture on the active Chrome tab: the desktop capture panel's target picker is the only entry point; no menu item or shortcut in v1.
