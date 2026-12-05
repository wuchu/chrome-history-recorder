## Context

The desktop package is built by electron-builder 26 for macOS arm64 (dmg + zip) with `asar: true`. The backend is deployed into `Resources/backend` by `prepare-package.mjs`. The Pi worker (`pi-worker/agent-worker.mjs`) is asar-unpacked and started from the main process via `utilityProcess.fork`; it imports `@earendil-works/pi-coding-agent` and `typebox`.

Both packages are currently devDependencies. electron-builder collects only production dependencies, so neither the worker's imports nor its transitive closure land in the package. The 2026-12-01 unsigned artifact confirms this: `app.asar` contains `pi-worker/agent-worker.mjs` but no `@earendil-works` or `typebox` module. Development runs never exercise this path, so the defect stayed hidden.

The Pi root entry is not a self-contained bundle: `dist/index.js` re-exports unbundled `dist/core/**` modules that import `@earendil-works/pi-ai`, `pi-mcp`, `pi-tui`, `jiti`, `undici`, `chalk`, `diff`, `ignore`, `minimatch`, and others. Packaging must therefore carry the whole dependency closure, not just one package.

An existing `desktop-app-runtime` requirement says the application SHALL be distributed signed and notarized with automatic updates. That remains the public-release target; this change only introduces an explicitly unsigned internal test path.

## Goals / Non-Goals

**Goals:**

- Make the packaged application able to start the Pi worker and complete a Copilot chat reply through Pi/Ollama.
- Produce an unsigned arm64 dmg that is distinguishable from the 2026-12-01 `0.1.0` build.
- Verify the packaged runtime (backend, Copilot, one media capture) before handing the artifact to testers.
- Optionally add a proper application icon when a 1024×1024 source asset exists.

**Non-Goals:**

- Developer ID signing, notarization, or Gatekeeper-free distribution.
- Auto-update feed generation (`latest-mac.yml`), `publish` configuration, or feed hosting.
- Release CI or GitHub Release automation.
- Chrome extension icon/store packaging.
- Unifying desktop, root, and extension version numbers.
- Bundling or tree-shaking the Pi worker to reduce package size.

## Decisions

### 1. Ship Pi as production dependencies instead of bundling the worker

Move `@earendil-works/pi-coding-agent` and `typebox` to `dependencies`. electron-builder then collects their full transitive closure into the package.

*Alternative rejected:* bundle `agent-worker.mjs` with esbuild. Pi performs runtime module loading through `jiti`, ships WASM (`quickjs-wasi`), and resolves sibling packages (`@earendil-works/pi-ai`, `pi-mcp`, `pi-tui`) at runtime; a static bundle is riskier for an internal build. Bundling remains a follow-up optimization for public releases.

### 2. Unpack the entire production `node_modules` tree

Set `asarUnpack` to `node_modules/**/*` in addition to `pi-worker/**/*`. Because the worker is unpacked, Node resolves its bare imports from `app.asar.unpacked/node_modules`; it never looks inside `app.asar`. Enumerating Pi's flattened pnpm closure by hand is brittle, so unpack everything that electron-builder already ships.

*Trade-off:* the installed tree has more individual files and `app.asar` shrinks accordingly. This is acceptable for an internal build and can be revisited together with worker bundling later.

### 3. Bump the desktop package to 0.1.1

electron-builder derives `CFBundleShortVersionString` and artifact names from `packages/desktop/package.json`. A plain patch version keeps Apple bundle-version rules simple and separates this artifact from the old `0.1.0` dmg. Product-level version unification is deferred.

### 4. Treat the icon as optional

If a 1024×1024 brand image exists, add `packages/desktop/build/icon.png`; electron-builder converts it to `icon.icns`. Verify `CFBundleIconFile` is no longer `electron.icns`. If no asset exists, ship the default icon; it does not block internal verification.

### 5. Smoke-test the packaged app against a temporary data home

The packaged app resolves the `production` profile by design. To respect the repository's data-safety rule, launch the packaged executable with `BMR_HOME` pointing at a temporary directory (for example `/tmp/bmr-internal-smoke`). `resolveDataHome` honors `BMR_HOME` even when packaged, so the smoke run never touches `~/.capture-browser/production`. Launch `Contents/MacOS/Capture Browser` directly rather than via `open`, so the environment variable is inherited.

Smoke sequence: launch → backend WebSocket/HTTP ready → one media save → Copilot chat message with Ollama reachable → assistant reply.

### 6. Leave signing and update metadata disabled

`dist:mac` stays unsigned, `publish` stays `null`, and `setupAutoUpdates` stays inert without `CAPTURE_BROWSER_UPDATE_URL`. The artifact is for internal testers only and the handoff note documents the Gatekeeper bypass.

## Risks / Trade-offs

- **Pi runtime still fails under packaged resolution** (dynamic `jiti` loads, WASM or optional modules) → verify with the packaged smoke before shipping the dmg; if it fails, fall back to esbuild-bundling the worker or vendoring the required subtree.
- **Package size grows by the Pi closure** → accepted for internal builds; revisit with worker bundling and dependency pruning before public release.
- **Unpacking all node_modules increases file count and later signing surface** → acceptable now; the public-release change will revisit asar layout and signing of nested binaries.
- **Unsigned artifact is quarantined by Gatekeeper** → handoff note documents right-click → Open or `xattr -dr com.apple.quarantine`.
- **Version drift (desktop 0.1.1 vs extension 0.4.0)** may confuse testers → label the artifact explicitly as the desktop internal build in the handoff note.

## Migration Plan

No data, schema, IPC, or runtime-contract changes. Testers can roll back by reinstalling the previous application; the packaged app continues to use the same `~/.capture-browser/production` layout. The package is generated locally from the current working tree without creating a commit; the build baseline is recorded as the HEAD commit plus a `git diff --stat` summary. No publish step exists.

## Open Questions

- Is a 1024×1024 brand icon available for this internal build?
- Does the Pi worker's full closure resolve correctly from `app.asar.unpacked` in a packaged utilityProcess? Resolved by the packaged smoke task.
