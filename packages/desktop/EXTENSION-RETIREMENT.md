# Chrome Extension: Bridge-Only Retention

The Chrome extension is no longer a second product surface. It is a minimal,
local-only bridge that gives the Capture Browser desktop app access to Chrome
tabs through `chrome.debugger`. Capture, storage, the media library, AI
processing, settings, and the agent all live in the desktop app.

## What the extension keeps

- One MV3 service worker that owns a single loopback WebSocket to the desktop
  bridge (`127.0.0.1:18768` production, `18778` development/test).
- The fixed bridge commands: `tabs.list`, `tabs.activate`, `debugger.attach`,
  `debugger.detach`, `events.subscribe`, `cdp.send`, `page.eval`, `body.open`.
- Metadata-only CDP event forwarding for subscribed sessions.
- Binary body streaming back to the desktop host.
- A read-only popup showing connection state, profile, port, sessions, Chrome
  version, and the last error.

## What was removed

- Side Panel, Options console, media browser, and offscreen document.
- The extension capture pipeline: debugger capture controller, page scan,
  one-shot capture, video download/assembly/probe, config mirror, and the VFS
  WebSocket/HTTP clients.
- Context menu and all capture/library/settings controls.
- Permissions beyond `debugger`, `scripting`, and `<all_urls>`.

## Boundaries

- The extension never connects to the app backend; all bytes reach storage
  through the desktop bridge.
- Only the desktop main process writes the workspace. The extension is a
  transport for browser data.
- Profile isolation still applies: a development extension build only talks to
  the development bridge port and profile; production access needs an explicit
  production profile and the real-data opt-in.

## Retire the bridge only if

- A supported Chrome workflow for capturing tab media no longer exists, or
- Chrome provides a stable first-party API that the desktop app can use without
  an extension.

Until then, keep the bridge protocol and the desktop host in sync and covered by
tests on both sides.
