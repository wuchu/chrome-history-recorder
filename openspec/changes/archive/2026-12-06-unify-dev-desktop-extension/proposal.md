## Why

The extension is now a loopback CDP bridge, but the development scripts still follow the pre-bridge shape: `pnpm dev` starts only the desktop stack, while `pnpm dev:extension-app` starts a standalone app backend that does not host `ChromeBridgeHost` and can write the same development workspace as the desktop backend. Developers therefore either run a stack where the extension cannot connect, or run two backend writers. A single dev command that boots the desktop and the bridge extension against one shared backend removes that trap and makes the bridge the default development path.

## What Changes

- **BREAKING** `pnpm dev` becomes the full development stack: it prepares the development profile, builds the app backend, starts the UI dev server, launches Electron, starts the extension dev build, and auto-launches Chrome.
- **BREAKING** Remove `dev:extension-app`; it launches a standalone app backend that does not host the bridge while the extension dials the desktop bridge port.
- **BREAKING** Remove `dev:no-browser` and the `NO_BROWSER` build branch; development always launches Chrome. The `dev-no-browser-mode` capability is retired.
- Keep focused development entry points: `dev:desktop:ui` (desktop only), `dev:extension` (extension package only, desktop bridge must already be running), `dev:app`, and `dev:vfs`.
- Debug instrumentation stays off by default. A separate opt-in command enables the Electron main inspector and renderer remote debugging.
- Align documentation and error hints with the unified command, and remove the obsolete backend/VFS constants left in the extension profile module.

## Capabilities

### New Capabilities

- `dev-workflow`: Defines the supported development commands, the single shared backend/bridge ownership model, default-off debug instrumentation, and the retained focused commands.

### Modified Capabilities

None. The `dev-no-browser-mode` capability is removed rather than modified; its spec folder is deleted during implementation.

## Impact

- Root `package.json` scripts and the concurrent dev launch composition.
- `packages/extension/package.json`, `wxt.config.ts`, and the no-browser instruction script.
- `packages/desktop` dev launch command for opt-in inspector flags.
- `README.md`, `packages/extension/README.md`, `AGENTS.md`, and developer command references in `ARCHITECTURE.md`.
- `scripts/data/dev-seed.ts` and `scripts/data/migrate-lib.ts` error hints that still mention `pnpm dev:extension-app`.
- `packages/extension/src/shared/profile.ts` dead backend constants and misleading comments.
- Retired capability spec `openspec/specs/dev-no-browser-mode`.
- No production runtime behavior changes; the bridge, backend, and capture pipelines stay as shipped.
