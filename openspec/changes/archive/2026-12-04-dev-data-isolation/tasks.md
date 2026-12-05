## 1. Profile foundation (vfs)

- [x] 1.1 Add `packages/vfs/src/profile.ts` with `DataProfile`, `resolveProfile()` (packaged/unpackaged, `BMR_PROFILE`, `BMR_ALLOW_REAL_DATA`), `resolveDataHome()` (`BMR_HOME`, default `~/.capture-browser`), `profilePaths()`, and `defaultPorts(profile, face)`; export it from `src/lib.ts`.
- [x] 1.2 Add data-home initialization helpers: `ensureDataHome()` writing `layout.json` (`version: 1`) and per-profile `profile.json` with `0700`/`0600` permissions; idempotent and safe when files exist.
- [x] 1.3 Implement `.workspace-profile.json` read/write/adopt plus `assertWorkspaceAdmitted()` for the matrix (production allows production/none anywhere; development requires a development marker under `<home>/development`; test requires a test marker under `$TMPDIR`) using realpath containment and rejecting contradictory markers.
- [x] 1.4 Extend `ensureWorkspace()` with an optional `{ profile }` that verifies or writes the marker; keep existing lenient behavior when no profile is supplied.
- [x] 1.5 Make `getDefaultWorkspacePath()` in `packages/vfs/src/config.ts` profile-aware (`<home>/<profile>/workspace`) while keeping CLI and `VFS_WORKSPACE` precedence intact.
- [x] 1.6 Add unit tests for profile resolution, path derivation, port defaults, marker adoption, and every admission-matrix row, including a symlinked workspace that escapes the development subtree.

## 2. Transport profile gates (vfs)

- [x] 2.1 Extend `WebSocketServerConfig` with an optional `profile`; when set, parse `?profile=<kind>` in `handleConnection`, close with code `4403` and a reason naming both profiles for missing/malformed/mismatched values before dispatching any message.
- [x] 2.2 Include `profile` in the `connected` confirmation and in the `vfs:connected` broadcast payload alongside `workspacePath`.
- [x] 2.3 Extend `HTTPServerConfig` with the optional `profile`; add `profile` to `GET /health` and `GET /` responses.
- [x] 2.4 Require `X-BMR-Profile` for `POST /upload` when a profile is configured: `403` before any temp file is created on missing/mismatch, and add the header to the `OPTIONS /upload` allow list.
- [x] 2.5 Add transport tests: accepted matching WS profile, `4403` for missing/mismatched profile with no RPC served, health/root payload fields, upload `403` leaves no file or row, CORS preflight header list.

## 3. App workspace selection and runtime (app)

- [x] 3.1 Move the launcher configuration to `<home>/<profile>/launcher.json` (with profile field) and stop reading the legacy platform path; keep read/write atomicity and tolerance for malformed files.
- [x] 3.2 Update `resolveWorkspace()` to use the profile default, keep CLI → `VFS_WORKSPACE` → launcher → default precedence, and run admission on every resolved source.
- [x] 3.3 Update `prepareWorkspaceAtStartup()` to create the profile subtree and workspace marker, adopt unmarked production workspaces, and fail with a single readable error and non-zero exit (no fallback, no transport or scheduler start) when admission fails.
- [x] 3.4 Implement profile resolution in the app entry from `BMR_PROFILE`/`BMR_HOME`, require the double opt-in for production when not packaged, and print a startup banner with profile, data home, workspace, and ports.
- [x] 3.5 Pass the resolved profile into the transport servers and extend `getWorkspaceConfig` responses with `profile` and `dataHomePath`.
- [x] 3.6 Confine the development archive: ignore a configured target outside `<home>/development/archive`, use the fixed target, and surface the configuration error in archive status; leave production behavior unchanged.
- [x] 3.7 Add app tests for launcher location, precedence plus admission, refusal paths, `getWorkspaceConfig` fields, archive confinement, and startup banner values.

## 4. Desktop profile runtime (desktop)

- [x] 4.1 Add `vfs` as a desktop workspace dependency and create a small desktop profile bootstrap that resolves the profile before `app.whenReady()`.
- [x] 4.2 Call `app.setName(...)` and `app.setPath('userData', <home>/<profile>/user-data)` before ready, create the directory with `0700`, and verify a dev and a production instance can coexist (separate single-instance locks).
- [x] 4.3 Derive backend WS/HTTP ports from `defaultPorts(profile, 'desktop')`, keep packaged overrides disabled, and pass `BMR_PROFILE` and `BMR_HOME` in the backend spawn environment.
- [x] 4.4 Verify the backend-reported profile on `vfs:connected`; treat a mismatch as a terminal backend error that suppresses restart attempts and shows a readable message.
- [x] 4.5 Namespace provider keychain entries per profile (`com.capturebrowser.pi.provider` for production, suffixed for development/test) and keep `PI_PROVIDER_KEYCHAIN_SERVICE` as an override.
- [x] 4.6 Show the development identity: window title/menu/app name suffix and a dev badge in the shell; expose profile, data home, workspace, and ports to the UI via the preload contract.
- [x] 4.7 Add focused tests for profile-derived ports, spawn environment, and handshake-mismatch handling where the code is extractable from the Electron entry.

## 5. Extension build profile (extension)

- [x] 5.1 Add `src/shared/profile.ts` exporting the build profile (from a `wxt.config.ts` define based on `BMR_PROFILE`, default `production`) and the WS/HTTP base URLs for 8765/8766 (production) and 9765/9766 (development).
- [x] 5.2 Replace every hardcoded endpoint (`file-manager`, `vfs-ws-client`, `assembly-client`, `http-upload`, offscreen health, media-browser URL helper) with the shared profile module.
- [x] 5.3 Append `?profile=<kind>` to the WebSocket URL, handle close code `4403` as a terminal mismatch (show both profiles, no automatic retry, manual retry button), and display the server profile after connect.
- [x] 5.4 Prefix extension storage keys with `bmr.<profile>.` so a dev build cannot read production UI state.
- [x] 5.5 Default the WXT dev Chromium profile to `<home>/development/extension-profile` (keep `CHROME_PROFILE_PATH` as an override).
- [x] 5.6 Type-check and build both extension profiles (`BMR_PROFILE=development pnpm --filter extension build`, production build) and confirm the generated manifest keys and endpoints.

## 6. UI surface (ui)

- [x] 6.1 Add a "Data & profile" settings section showing profile, data home, workspace, marker status, and ports, using the extended preload bridge.
- [x] 6.2 Add a development badge to the shell identity when the profile is not production.
- [x] 6.3 Build the UI and verify it renders with the development profile data from the seeded backend.

## 7. Migration command

- [x] 7.1 Create `scripts/data/` (TypeScript run with `tsx`) and add the root scripts `data:migrate`; read the legacy launcher path per platform and honor `BMR_HOME`.
- [x] 7.2 Implement detection and `--dry-run`: source paths, destination paths, device/volume comparison, rename vs copy plan, free-space check, verification plan, and no filesystem writes.
- [x] 7.3 Implement the guard: abort on a live `migration.lock`, on any answering backend health endpoint (both faces), or on recent `vfs.db-wal`/`vfs.db-shm` activity, with an explanation of what blocked it.
- [x] 7.4 Implement the migration: create the production skeleton, rename on the same volume or copy on a different volume, copy legacy user data without deleting it, and keep sources for rollback.
- [x] 7.5 Implement verification before switching: blob count and total bytes, sampled SHA-256 (at least 20 blobs), `PRAGMA integrity_check` and `PRAGMA quick_check`; only then write the production marker and `launcher.json`.
- [x] 7.6 Preserve the launcher as `.legacy`, write the compatibility launcher pointer at the legacy path, record `migration-state.json`, support `--resume`, detect a completed migration, refuse silent overwrite of a non-empty destination, and print rollback instructions.
- [x] 7.7 Add migration tests using temporary source and destination trees: dry run performs no writes, non-empty destination refusal, resume, verification failure keeps the old launcher, successful report contents.

## 8. Development setup and seeding

- [x] 8.1 Implement `dev:setup` (idempotent): create the development subtree, `profile.json`, development workspace marker, launcher, default `workspace/config.json`, `archive/`, and `extension-profile/`.
- [x] 8.2 Implement the fixture generator: deterministic JPEG/PNG/WebP/GIF via `sharp`, BMP via a raw-pixel BMP encoder, multiple dimensions and labels, plus the bundled MP4/M4A fixtures; add `sharp` to root devDependencies.
- [x] 8.3 Implement `dev:seed`: refuse while the development backend answers, ingest fixtures through `VFSAPI.saveFile`, and verify duplicate runs produce no new rows or blobs.
- [x] 8.4 Seed representative state through the SQLite API: source URLs/domains, AI filenames/confidence/model, tags with usage/aliases/pinned, starred and noted files, a trashed file, completed/pending/failed tasks, and a config with classification paused.
- [x] 8.5 Add `--reset` and `--ai` behavior: reset delegates to the guarded reset; `--ai` enqueues classify tasks instead of writing classification fields; default remains offline-only.
- [x] 8.6 Implement `dev:doctor`: print profile, home, workspace, launcher, marker, ports, and migration state; exit non-zero on marker/containment/launcher/port mismatches.
- [x] 8.7 Implement `dev:reset` with realpath, directory-name, parent, marker, no-nested-non-development-workspace, and protected-path assertions; never delete the home root, user home, filesystem root, or production paths.
- [x] 8.8 Wire root scripts (`dev` runs `dev:setup` plus a seed hint, `dev:setup`, `dev:seed`, `dev:doctor`, `dev:reset`, `data:migrate`) and export `BMR_PROFILE=development` from the dev scripts.
- [x] 8.9 Add script tests: fixture determinism (generate twice and compare hashes), reset guards abort without deletion, doctor exits non-zero on mismatch, seed idempotency.

## 9. Test profile plumbing

- [x] 9.1 Set `BMR_PROFILE=test` in `vitest.config.ts` and add a helper that creates a `test`-marked workspace under `$TMPDIR` with ephemeral ports.
- [x] 9.2 Update transport and workspace tests to either pass an explicit test profile or rely on the documented lenient library behavior; ensure no test reads `BMR_HOME` or the real home directory.
- [x] 9.3 Run `pnpm test` and fix regressions across `vfs`, `ai`, `app`, `desktop`, and the extension packages.

## 10. Documentation and end-to-end verification

- [x] 10.1 Update `README.md` and `ARCHITECTURE.md` with the data home layout, profile rules, ports, migration, and development commands; note the breaking path change.
- [x] 10.2 Run `pnpm lint`, `pnpm format:check`, `pnpm build`, and `pnpm test` and resolve failures.
- [x] 10.3 Manual verification: `pnpm data:migrate --dry-run` report, `pnpm dev:setup` twice, `pnpm dev:seed` twice, `pnpm dev:doctor`, launch the development desktop (ports, badge, seeded library, refusal against the production workspace), and launch a production read-only check without modifying real data.
