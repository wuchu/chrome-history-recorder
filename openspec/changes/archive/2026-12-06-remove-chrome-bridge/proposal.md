## Why

The Chrome extension was reduced to a loopback CDP bridge in `replace-extension-with-chrome-bridge`, but that bridge still costs a separate package, a wire protocol implemented on both sides, an unpacked-extension setup step, MV3 worker-suspension failures, the Chrome "debugging this browser" infobar, and DevTools attach conflicts. The desktop already captures its own content views through the full session, ledger, mux, and ingest pipeline, so the only remaining value of the bridge is capturing the user's daily Chrome profile — a capability that is not required for the product and is the source of most of the remaining friction.

## What Changes

- **BREAKING** Remove external Chrome capture: no bridged Chrome tab can be selected or captured. Capture targets collapse to local desktop content views.
- **BREAKING** Remove the six `chrome_*` agent tools and the `Chrome 桥` tool category; the agent surface becomes desktop-only.
- Delete `packages/extension` entirely, including WXT config, the MV3 service worker, the status popup, shared bridge protocol/profile constants, committed icon set, and extension tests.
- Delete the desktop bridge stack: `chrome-bridge/host.ts`, `chrome-bridge/protocol.ts`, the remote capture target adapter, bridge IPC channels and preload events, bridge state types, and the capture panel's Chrome target branch.
- Remove the settings "Chrome 桥接" card and its bridge status display.
- Remove the profile-scoped bridge port (`18768`/`18778`), the `CAPTURE_BRIDGE_PORT`/`CAPTURE_BRIDGE_EXTENSION_IDS` inputs, and the development extension-profile directory creation.
- **BREAKING** `pnpm dev` no longer starts an extension dev build or launches Chrome; remove `dev:extension`, `build:extension`, and `zip`.
- Retire the `chrome-bridge` capability spec and update every active spec that states remote-target, bridge-tool, extension-doc, extension-icon, or UI/extension isolation behavior.
- Delete `packages/desktop/EXTENSION-RETIREMENT.md`, the extension README, and rewrite active docs (`AGENTS.md`, `ARCHITECTURE.md`, `README.md`) around a desktop-only surface.
- Keep the `CaptureTarget` / `DebuggerChannel` / `PageFetcher` seams used by local capture; only the Chrome adapters and bridge transport are deleted.
- Leave existing on-disk extension profile directories and user data untouched; stop generating and referencing them.

## Capabilities

### New Capabilities

<!-- None: this change only removes capabilities. -->

### Modified Capabilities

- `desktop-capture-host`: remove the remote Chrome capture target and remote target lifecycle requirements; scope capture and host-driven configuration to local content views; drop the extension-parity comparison.
- `capture-session`: session identity and lifecycle are scoped to local content views only; remove the bridged-Chrome target identity and bridge-disconnect ending.
- `desktop-tool-catalog`: remove the `Chrome 桥` category and its six tools; the catalog categories and read/write set shrink accordingly.
- `dev-workflow`: remove the extension dev build, Chrome launch, extension-only command, extension profile requirement, and extension bridge documentation from the development surface.
- `architecture-consistency`: active docs and package layout describe a desktop-only runtime surface with no extension package.
- `brand-icon`: icon generation produces only the desktop application icon; remove the extension icon set and cross-artifact parity requirements.
- `desktop-ui-package`: remove the `ui`/`extension` isolation clauses now that the extension package does not exist.
- `desktop-options-console`: remove the extension Options/isolation clauses now that the extension package does not exist.

## Impact

- Removed package: `packages/extension`.
- `packages/desktop`: bridge host and protocol, remote target adapter, chrome tools, tool catalog/policy entries, main-process wiring, IPC contract, preload surface, capture target resolution.
- `packages/ui`: capture panel target picker, settings bridge card, bridge types and events, tools settings surface.
- `packages/vfs`: `bridge` port and `extensionProfilePath`.
- Root scripts and tooling: `dev`, `dev:extension`, `build`, `build:extension`, `zip`, icon generation, dev data setup/doctor.
- Tests: bridge host, bridge client, chrome tools, tool catalog, dev command surface, workspace config.
- Specs and docs: retire `chrome-bridge`; modify the eight capabilities above; update `AGENTS.md`, `ARCHITECTURE.md`, `README.md`; delete extension-specific docs.
- Users: Chrome-tab capture and the Chrome agent tools are gone; capturing continues for tabs opened inside the desktop app. No production data is deleted.
