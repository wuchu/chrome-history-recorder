# Proposal: dev-data-isolation

## Why

Development runs currently touch real user data. The desktop backend resolves its workspace from the user-level launcher configuration, which points at `~/.vfs-workspace` (a 5.5 GB real media library on this machine); Electron `userData` is not profile-scoped; and the extension dev build hardcodes the real `8765`/`8766` endpoints. A debug action such as purge, empty trash, requeue, or archive can mutate or delete production media, and there is no inspectable boundary between development and real data.

A single data home with a profile-first layout makes the boundary explicit on disk, while storage- and transport-level checks make it enforceable. All existing data is treated as production and migrated once; the development profile starts from generated fixture data.

## What Changes

- Introduce a unified data home (default `~/.capture-browser`, overridable with `BMR_HOME`) with profile-first subtrees `production/`, `development/`, and `test` workspaces outside the home (temporary directories).
- Each profile subtree owns `profile.json`, `launcher.json`, `user-data/`, and a default `workspace/`; the development subtree additionally owns `archive/` and `extension-profile/`.
- Resolve `BMR_PROFILE` (`production | development | test`) exactly once and derive every path and port from it. Packaged desktop is production; unpackaged Electron and source runs are development; the backend always receives an explicit profile; asking a non-packaged binary for production requires the deliberate double opt-in `BMR_ALLOW_REAL_DATA=1`.
- **BREAKING**: the default workspace moves from `~/.vfs-workspace` to `<home>/<profile>/workspace`, and the launcher configuration moves from the platform config directory to `<home>/<profile>/launcher.json`. Production may still point at an external or mounted workspace; development must stay inside its subtree.
- Add a workspace profile marker (`.workspace-profile.json`). VFS refuses to open a workspace whose marker or location contradicts the running profile; legacy unmarked workspaces are treated as production and adopted in place.
- Add a transport profile handshake. WebSocket and HTTP report the server profile; clients declare theirs; mismatched clients are rejected server-side. Development uses distinct ports (desktop `18775`/`18776`, standalone `9765`/`9766`) and the extension derives endpoints from the build profile instead of hardcoded values.
- **BREAKING** for development usage: development runs can no longer open the real workspace or connect to the production backend, even with `VFS_WORKSPACE`/`--workspace` or manual port overrides.
- Migrate all existing data as production with an explicit, verified, non-destructive command: `~/.vfs-workspace` → `<home>/production/workspace`; the legacy launcher file → `<home>/production/launcher.json`; legacy user data (`~/Library/Application Support/desktop`: omnibox history, agent runs/chat, preferences) → `<home>/production/user-data`.
- Generate development seed data through the normal ingest path (images, videos, tags, tasks, sample config) and provide `dev:setup`, `dev:seed`, `dev:reset`, and `dev:doctor` commands. Development archive copies are confined to `<home>/development/archive`; cloud provider keychain entries are namespaced per profile; the desktop shows a development profile badge.
- Tests run under the `test` profile in `$TMPDIR` and never touch the data home.

## Capabilities

### New Capabilities

- `data-home`: unified data home layout, profile-first subtrees, path and port derivation, layout versioning.
- `data-profile-isolation`: profile determination, workspace marker and containment enforcement, transport handshake, archive and keychain gating, development UI signaling.
- `data-migration`: one-time, verified migration of the existing workspace, launcher configuration, and legacy user data into the production profile, including rollback.
- `dev-data-seeding`: development fixtures and setup/seed/reset/doctor tooling.

### Modified Capabilities

- `app-workspace-selection`: resolution precedence, launcher configuration location, profile-aware defaults, containment rules, and the production-only external workspace exception.
- `desktop-app-runtime`: per-profile `userData` and ports, development/production coexistence, and window identity.
- `vfs-websocket-server`: profile in the connection confirmation and rejection of mismatched clients.
- `vfs-http-api`: profile in health responses and profile-checked uploads.
- `websocket-client`: profile-aware endpoints and mismatch handling.
- `media-archive-sync`: development archive target confined to the development subtree.

## Impact

- `packages/vfs`: new profile module (types, resolution, marker read/write/validate), profile-aware default paths, `ensureWorkspace` guard, WebSocket/HTTP profile handshake.
- `packages/app`: profile-aware launcher configuration and workspace validation, startup banner and health profile, media archive gate.
- `packages/desktop`: early `app.setPath('userData')`/`app.setName`, profile-derived ports, backend spawn environment and handshake verification, keychain service namespacing, development badge in the shell.
- `packages/extension`: centralized profile-aware endpoints, WebSocket client profile declaration, storage key namespacing, dedicated WXT browser profile for development.
- `packages/ui`: development badge and data-home display in settings.
- Root tooling: `scripts/dev-profile.mjs`, `data:migrate`, `dev:setup`, `dev:seed`, `dev:reset`, `dev:doctor`, Vitest `test` profile; documentation updates in `README.md` and `ARCHITECTURE.md`.
- Data: existing 5.5 GB workspace and 477 MB legacy user data move into `production/`; development data is generated and can be recreated at will.
