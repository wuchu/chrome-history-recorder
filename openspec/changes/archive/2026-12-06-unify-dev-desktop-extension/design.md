## Context

`replace-extension-with-chrome-bridge` reduced the extension to a loopback CDP bridge. The desktop main process now owns `ChromeBridgeHost`, the embedded `BackendManager`, and the capture service; the extension only dials `ws://127.0.0.1:18778` in development. The development scripts did not move with that architecture:

- `pnpm dev` builds the app and starts the UI dev server plus Electron. It never starts the extension.
- `pnpm dev:extension-app` starts a standalone `app` backend on 9765/9766 and the extension dev build. The standalone backend has no `ChromeBridgeHost`, so the extension cannot connect. If the desktop app also runs, both backends can write the same `development/workspace`.
- `pnpm dev:no-browser` preserves a headless extension build mode whose documentation still describes manually loading the extension and pressing F12 for a panel that no longer exists.
- The extension build profile defaults to `production` when `BMR_PROFILE` is unset, so a focused `pnpm dev:extension` currently dials 18768 while the desktop dev bridge listens on 18778.
- `packages/extension/src/shared/profile.ts` still exports backend ports, VFS URLs, storage keys, and a 4403 close code that no extension module consumes.
- `README.md`, `packages/extension/README.md`, `AGENTS.md`, `dev-seed`, and `migrate-lib` still reference the retired commands or the retired extension-to-app transport.

The desktop still embeds the only supported backend and bridge host. There is no viable standalone extension-only stack: Electron cannot load the MV3 extension, and the extension cannot attach CDP without Chrome. Development therefore has to be composed around one desktop process.

## Goals / Non-Goals

**Goals:**

- Make `pnpm dev` the single full-stack development command: one development profile, one backend writer, one bridge host, desktop UI, Electron, extension, and Chrome.
- Remove the misleading standalone app + extension command and the no-browser mode.
- Keep debugging opt-in and off by default.
- Leave focused commands for desktop-only, backend-only, and extension-package work.
- Remove the stale docs, hints, and dead profile exports that still describe the pre-bridge extension.

**Non-Goals:**

- Changing production runtime behavior, bridge protocol, capture engine, or backend composition.
- Loading the Chrome extension inside Electron.
- Adding a process supervisor, readiness daemon, or new third-party dependency for the dev stack.
- Reworking backend hot reload; the app backend remains a built artifact in dev.
- Auto-opening extension service-worker DevTools.

## Decisions

### D1: One full-stack command rooted at the desktop process

`pnpm dev` runs, in order: `dev:setup`, `build:app`, then a single `concurrently` group containing the UI Vite server, the extension dev build, and the Electron launcher (which waits for the UI server before starting). Electron starts the only `BackendManager` and `ChromeBridgeHost`; the extension connects to 18778.

`pnpm dev:desktop:ui` keeps the current desktop-only composition. `dev:extension` stays as a package-level watch command but requires an already-running desktop bridge; `dev:app` and `dev:vfs` stay for backend-only work.

Why not keep `dev:extension-app`: the standalone app cannot host the bridge, and running it beside the desktop creates two writers on one workspace. Why not move the bridge into `app`: the bridge needs window/CDP control and belongs to the desktop main process, as decided in the bridge change.

### D2: Concurrent start, no readiness gate

The extension starts alongside Electron rather than waiting for the bridge port. `BridgeClient` already reconnects with 500ms→10s backoff and re-handshakes, so a Chrome window that opens first only shows a brief disconnected popup. A readiness gate would add a supervisor process and a failure mode where a broken desktop silently prevents Chrome from launching.

Alternative: a `scripts/dev.ts` supervisor that polls 18778 before spawning WXT. Rejected for v1; add it only if reconnect noise proves disruptive.

### D3: Force the development profile for every dev child

The shared `concurrently` environment sets `BMR_PROFILE=development`, and the focused `dev:extension` command sets it as well. This makes the extension bake the 18778 bridge port and prevents an unset profile from silently producing a production bridge build. `pnpm dev` also runs `dev:setup`, so a fresh clone gets the development profile, workspace marker, launcher, archive target, and extension Chromium profile before any process starts.

### D4: Debug instrumentation is a separate opt-in command

`pnpm dev` passes no inspector flags. `pnpm dev:debug` runs the same stack with `--inspect=9229` for the Electron main process and `--remote-debugging-port=9444` for renderer targets. The desktop dev launcher reads an explicit environment flag and appends those arguments; packaged builds and normal dev runs are unchanged.

The extension service worker is still debugged through `chrome://extensions`; auto-opening that page is not part of this change. Chrome DevTools and `chrome.debugger` cannot both attach to a captured tab, so tab-level DevTools remains incompatible with active capture and is documented as such.

### D5: Retire the no-browser mode completely

Remove the root `dev:no-browser`, the extension `dev:no-browser`, `scripts/print-instructions.mjs`, the `NO_BROWSER` branch in `wxt.config.ts`, and the `dev-no-browser-mode` capability spec. Development always launches Chrome. The extension popup is the supported UI; there is no panel-loading workflow to explain.

### D6: Remove stale references and dead extension exports

Error hints in `dev-seed` and `migrate-lib` point at the development desktop instance only. Documentation lists the unified and focused commands. `packages/extension/src/shared/profile.ts` keeps only the build-profile type and `BUILD_PROFILE`; backend ports, VFS URLs, storage keys, and the 4403 close code are deleted.

## Risks / Trade-offs

- **Chrome opens before the bridge listens** → reconnect backoff shows a brief disconnected state; capture actions fail with the existing actionable bridge error until connected.
- **WXT exits when Chrome closes** → the rest of the stack keeps running; reopening Chrome or rerunning the command reconnects. `concurrently` is not configured to kill Electron when the extension watcher exits.
- **A second dev stack on the same machine** → Electron's single-instance lock covers the desktop; a second WXT launch may collide on the development Chromium profile. The existing profile lock behavior is unchanged and documented as a single-instance dev workflow.
- **`dev:app` run beside the desktop** → still a second writer. The unified command never starts it, and the docs keep backend-only work separate from full-stack development.
- **Main-process edits still need a rebuild/restart** → unchanged; `dev:electron` compiles before launch, and UI Fast Refresh plus extension HMR remain the only hot paths.
- **Debug ports disabled by default** → no accidental exposed inspector; developers opt in with `dev:debug` and can collide on 9229/9444 if another instance already uses them.

## Migration Plan

1. Replace the root `dev` composition and add `dev:debug`; set `BMR_PROFILE=development` for the shared dev environment and focused extension command.
2. Add opt-in inspector/remote-debugging arguments to the desktop dev launcher.
3. Remove `dev:extension-app`, `dev:no-browser`, the extension no-browser script, and the `NO_BROWSER` branch; delete the retired spec.
4. Update docs, error hints, and the extension profile module.
5. Verify `pnpm dev`, `pnpm dev:debug`, `pnpm dev:desktop:ui`, tests, lint, and build.

Rollback: restore the previous root/extension scripts and `NO_BROWSER` branch; no production data or runtime contracts change.

## Open Questions

- Should `dev:desktop:ui` also force `BMR_PROFILE=development`? Assumed yes for consistency.
- Should `dev:extension` stay publicly listed? Assumed yes, documented as requiring a running desktop bridge.
- Should the debug command use ports 9229/9444 or configurable values? Assumed fixed defaults for v1.
