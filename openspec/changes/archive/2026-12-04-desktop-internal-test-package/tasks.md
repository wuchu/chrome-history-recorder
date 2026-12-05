## 1. Dependency packaging

- [x] 1.1 In `packages/desktop/package.json`, move `@earendil-works/pi-coding-agent` and `typebox` from `devDependencies` to `dependencies`; run `pnpm install` and keep the updated `pnpm-lock.yaml`.
- [x] 1.2 In `packages/desktop/electron-builder.yml`, extend `asarUnpack` with `node_modules/**/*` so the unpacked Pi worker can resolve its dependency closure from `app.asar.unpacked/node_modules`.
- [x] 1.3 Bump `packages/desktop/package.json` version from `0.1.0` to `0.1.1`.
- [x] 1.4 If a 1024×1024 brand image is available, add it as `packages/desktop/build/icon.png`; otherwise record that the internal build keeps the default Electron icon.

## 2. Packaged build

- [x] 2.1 Record the build baseline (HEAD commit + `git diff --stat` summary; build directly from the working tree without creating a commit), then run `pnpm lint` and `pnpm test`.
- [x] 2.2 Run `pnpm --filter desktop dist:mac:dir` to produce `packages/desktop/release/mac-arm64/Capture Browser.app`.
- [x] 2.3 Inspect the bundle: `Info.plist` shows `CFBundleShortVersionString 0.1.1` (and the new icon file when 1.4 was applied); `app.asar.unpacked/node_modules` contains `@earendil-works` and `typebox`; `pi-worker/agent-worker.mjs` is present.
- [x] 2.4 Launch the packaged binary directly with an isolated data home, e.g. `BMR_HOME=/tmp/bmr-internal-smoke "…/Capture Browser.app/Contents/MacOS/Capture Browser"`; confirm backend WebSocket/HTTP readiness and no `MODULE_NOT_FOUND`.

## 3. Packaged smoke

- [x] 3.1 In the packaged app, save one image into the media library and confirm the thumbnail renders.
- [x] 3.2 With Ollama reachable, send one Copilot chat message and confirm an assistant reply is produced through the bundled Pi worker.
- [x] 3.3 Quit and relaunch the packaged app; confirm the chat history and the saved media item are still readable.

## 4. Artifact and handoff

- [x] 4.1 Run `pnpm --filter desktop dist:mac` and confirm the dmg/zip carry version `0.1.1`.
- [x] 4.2 Write the internal handoff note: unsigned build (right-click → Open or `xattr -dr com.apple.quarantine`), production data lives under `~/.capture-browser/production`, Copilot requires a local Ollama model, and updates are not enabled.
- [x] 4.3 Optionally record the packaged smoke result in `packages/desktop/MANUAL-CHECKLIST.md`.

## 5. Verification

- [x] 5.1 Run `pnpm format:check`.
- [x] 5.2 Run `openspec validate desktop-internal-test-package --strict`.
