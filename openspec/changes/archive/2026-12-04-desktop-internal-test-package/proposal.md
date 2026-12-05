## Why

The current `dist:mac` output cannot run the Copilot: `pi-worker/agent-worker.mjs` imports `@earendil-works/pi-coding-agent` and `typebox`, both declared as devDependencies, so electron-builder excludes them and the packaged app fails at runtime with `MODULE_NOT_FOUND`. Before investing in signing, notarization, update feeds, and release CI, we need a working unsigned internal test package that can be verified on real machines.

## What Changes

- Move the Pi runtime packages (`@earendil-works/pi-coding-agent`, `typebox`) from `devDependencies` to `dependencies` so electron-builder ships the worker's runtime closure.
- Unpack the packaged production `node_modules` tree so the asar-unpacked Pi worker can resolve its dependencies from disk.
- Bump the desktop package version (0.1.0 → 0.1.1) so the new internal artifact is distinguishable from the 2026-12-01 unsigned 0.1.0 build.
- Add an application icon when a 1024×1024 source image is available; otherwise keep the Electron default icon for this internal build.
- Require a packaged smoke: backend ready, one media capture, and one Copilot chat reply through Pi/Ollama.
- Explicitly out of scope: Developer ID signing, notarization, `latest-mac.yml` update feed, release CI, extension store packaging, and version unification across packages.

## Capabilities

### New Capabilities

- None.

### Modified Capabilities

- `desktop-app-runtime`: "Packaging and update" distinguishes public signed/notarized releases from unsigned internal test builds, and packaged builds must contain the runtime dependencies of bundled workers.

## Impact

- `packages/desktop/package.json`: dependency section and version.
- `packages/desktop/electron-builder.yml`: `asarUnpack` coverage for `node_modules`.
- `packages/desktop/build/icon.png` (or `.icns`), only if a source asset exists.
- `pnpm-lock.yaml`.
- No runtime application code, IPC, database schema, or user-data changes.
