# Design: Development data isolation

## Context

Development currently shares every real data location with production:

- The standalone backend resolves its workspace through the user-level launcher configuration
  (`~/Library/Application Support/browser-media-recorder/config.json`), which points at
  `~/.vfs-workspace` (5.5 GB of real media on this machine).
- The Electron host uses the default `userData` directory
  (`~/Library/Application Support/desktop`, 477 MB of omnibox history, agent runs, preferences).
- The extension dev build hardcodes `ws://localhost:8765` and `http://localhost:8766`.
- The media archive, purge/empty-trash handlers, and the provider keychain can all reach real
  destinations from a development run.

Nothing in the current code prevents a debug session from purging or archiving real media. The
proposal treats all existing data as production and introduces a single data home with a
profile-first layout. This design explains how the boundary is enforced, how existing data is
migrated, and how development data is generated.

The change touches `vfs`, `app`, `desktop`, `extension`, `ui`, and root tooling, so a design
document is warranted. The existing tests run in Node and already use temporary workspaces,
which gives a natural place for the `test` profile.

## Goals / Non-Goals

**Goals:**

- Make "development can only touch development data" a property enforced at four independent
  layers: profile selection, workspace admission, transport handshake, and behavior confinement.
- Move the default workspace, launcher configuration, and Electron `userData` under one data home
  (`~/.capture-browser` by default) with `production/`, `development/`, and external test
  workspaces.
- Migrate the existing workspace, launcher configuration, and legacy user data into
  `production/` safely (verify before switching, keep rollback possible).
- Generate a deterministic development library through the real ingest path so UI and pipeline
  debugging need no real media, network, or Ollama.
- Let a development run and a production run coexist on the same machine without sharing a port,
  a lock, or a database file.

**Non-Goals:**

- Multi-user accounts or per-user homes; the data home is per OS user.
- Encrypting the workspace or changing the SQLite schema.
- Automatically migrating on first launch; migration stays an explicit, inspectable command.
- Migrating any development data; development starts from generated fixtures.
- Changing production archive semantics (mounted-local-directory copy, activation baseline,
  one-way archive) or keychain storage format beyond the service-name namespace.
- Windows/Linux verification beyond path derivation; this machine is macOS, and migration will be
  exercised there first.

## Architecture Overview

The boundary is four gates that must all agree:

```
Gate 1  Profile selection      BMR_PROFILE + packaged/unpackaged + BMR_ALLOW_REAL_DATA
        (desktop / app / ext)  resolves exactly one profile before any path or port is chosen
                 |
Gate 2  Workspace admission    workspace marker + realpath containment
        (app -> vfs)           production: marker=production|none, anywhere
                               development: marker=development, under <home>/development
                               test: marker=test, under $TMPDIR
                 |
Gate 3  Transport handshake    profile-specific ports + declared profile
        (vfs servers)          ?profile=<kind> on WS, 4403 before RPC
                               X-BMR-Profile on POST /upload, 403 on mismatch
                 |
Gate 4  Behavior confinement   dev archive fixed path, profile keychain namespace,
        (app / desktop / ui)   dev identity, profile in settings and startup banner
```

A run that fails any gate refuses to start; there is no fallback workspace, profile, or port.

## Decisions

### D1: One data home, profile-first subtrees

Use `<data-home>/<profile>/...` instead of separate production and development roots. The data
home defaults to `~/.capture-browser` and is overridable with `BMR_HOME`. Directories are created
with mode `0700`; JSON metadata files with `0600`.

```
<data-home>/                          ~/.capture-browser
  layout.json                         { "version": 1, "createdAt": "..." }
  production/
    profile.json                      { "kind": "production", "createdAt": "...", "appVersion": "..." }
    launcher.json                     { "version": 1, "workspacePath": "<home>/production/workspace" }
    user-data/                        Electron userData (sessions, prefs, omnibox, agent runs)
    workspace/                        vfs.db, blobs/, thumbnails/, config.json, marker
  development/
    profile.json
    launcher.json
    user-data/
    workspace/
    archive/                          fixed development archive target
    extension-profile/                dedicated Chromium profile for the dev extension
```

`test` workspaces are not stored in the home: the test profile requires a workspace under the OS
temporary directory and ephemeral ports.

Rationale: one owned home gives a single backup/deletion boundary and makes the profile visible in
every path. Alternatives considered: separate top-level roots (`~/.capture-browser` and
`~/.capture-browser-dev`) — rejected because paths would no longer share a common admission root
and the development reset guard could not be expressed as one subtree; putting profile subtrees
after the data type (`<home>/workspace/<profile>`) — rejected because deleting "the workspace" or
"user data" would then span profiles.

### D2: One profile resolver in `vfs`

Add `packages/vfs/src/profile.ts` and export it from `packages/vfs/src/lib.ts`. It owns:

- profile kinds `production | development | test` and validation;
- `resolveProfile(context)` (packaged/unpackaged, env, double opt-in);
- `resolveDataHome()` from `BMR_HOME`;
- `profilePaths(home, profile)` including workspace, launcher, userData, archive, extension
  profile;
- marker read/write/adopt and `assertWorkspaceAdmitted(...)`;
- `defaultPorts(profile, face)` for the desktop and standalone faces.

`packages/app` and `packages/desktop` consume this module instead of reimplementing the rules;
`desktop` adds `vfs` as a workspace dependency. The extension cannot import `vfs` (Chrome bundle),
so it gets a small build-time profile module with the same constants.

Alternatives considered: a new shared `packages/config` package — more ceremony for one module;
duplicating rules in each package — rejected because the gates must agree exactly.

### D3: Profile resolution rules

| Context | Default | Selecting production | Notes |
| --- | --- | --- | --- |
| Packaged desktop (`app.isPackaged`) | production | allowed | Real product; dev profile still selectable for testing |
| Unpackaged desktop (`electron .`) | development | `BMR_PROFILE=production` **and** `BMR_ALLOW_REAL_DATA=1` | Running against real data is deliberate |
| Standalone app (`node dist/index.js`, `pnpm dev`) | development | same double opt-in | `pnpm dev` scripts export `BMR_PROFILE=development` explicitly |
| Vitest (`pnpm test`) | test | not applicable | Workspaces under `$TMPDIR`; ports bound to `0` |
| Migration CLI | production target | explicit command | Never selects development |
| Extension build | production | `BMR_PROFILE=production pnpm build:extension` | `pnpm dev` builds with `BMR_PROFILE=development` |

The desktop host always passes `BMR_PROFILE` and `BMR_HOME` explicitly to the backend utility
process. The backend never infers its profile from the workspace or from the launcher file.

Rationale: an unpackaged binary is the only context where a debug run can exist, so that is where
the opt-in is required. Double opt-in (profile plus an allow flag) prevents a stray exported
variable from unlocking real data. Alternatives considered: relying on `NODE_ENV` — ambiguous and
absent in packaged builds; a per-build constant — cannot run the same build against both profiles
for testing.

### D4: Workspace admission (Gate 2)

Marker `.workspace-profile.json` at the workspace root records `{ profile, createdAt }`. The
admission matrix is normative in the `data-profile-isolation` spec; implementation notes:

- `production`: marker `production` or missing is accepted. A missing marker is adopted by writing
  a `production` marker before `ensureWorkspace` creates tables. External and mounted workspaces
  are allowed, subject to writability.
- `development`: the realpath of the workspace must be strictly inside
  `<data-home>/development`; the marker must be `development`. A missing marker inside the
  development subtree is a refusal, not an adoption, so an unmarked real workspace can never be
  opened there.
- `test`: realpath must be inside the OS temporary directory; marker must be `test`.
- A marker that contradicts the running profile is refused regardless of location.

Admission runs in `prepareWorkspaceAtStartup()` before the SQLite handle is opened and before
transport servers and schedulers start. On refusal the process prints a single error containing
the profile, workspace, and marker, and exits non-zero.

`ensureWorkspace` gains an optional `{ profile }` parameter; when present it verifies/creates the
marker. Library tests and ad-hoc usage without a profile keep today's behavior.

Alternatives considered: enforcing inside every `VFSAPI` call — noisy, breaks library tests, and
does not prevent the database from being opened; an allow-list file of approved workspaces —
another file to keep in sync and easy to bypass.

### D5: Transport handshake (Gate 3)

Default ports:

| Face | Production (WS / HTTP) | Development (WS / HTTP) |
| --- | --- | --- |
| Desktop embedded backend | 18765 / 18766 | 18775 / 18776 |
| Standalone app | 8765 / 8766 | 9765 / 9766 |

- WebSocket: clients connect to `ws://localhost:<port>?profile=<kind>`. When the server is
  configured with a profile, it compares the declaration in `handleConnection` before dispatching
  any message. Missing, malformed, or mismatched values close the socket with code `4403` and a
  reason naming both profiles. The initial `connected` message and the broadcast `vfs:connected`
  event add `profile` next to `workspacePath`.
- HTTP: `GET /health` and `GET /` report `profile` plus `workspacePath`. `POST /upload` requires
  `X-BMR-Profile` equal to the server profile; otherwise `403` before the temp file is created.
  `OPTIONS /upload` allows the header.
- Existing port override environment variables remain (`VFS_WS_PORT`, `VFS_HTTP_PORT`,
  `CAPTURE_BACKEND_WS_PORT`, `CAPTURE_BACKEND_HTTP_PORT`). Overrides change the port only; the
  handshake still rejects a client from another profile. Packaged builds keep ignoring desktop
  backend overrides, as today.

The transport servers accept an optional profile in their config. When it is absent (unit tests,
embedding) the legacy lenient behavior is preserved; the app always supplies it. This keeps
existing transport tests meaningful while making the shipped runtime strict.

Rationale: ports alone are a weak boundary because a dev client can be configured to the prod
port and environment overrides exist; the declared handshake makes the mismatch explicit and
observable in the UI. Alternatives considered: a shared token file in the data home — another
secret to manage and rotate; binding dev servers to a different interface — does not help local
clients.

### D6: Electron identity and storage

Before `app.whenReady()`:

1. `resolveProfile(...)` from packaged state and env (double opt-in for unpackaged production).
2. `ensureDataHome()` and `profilePaths()`.
3. `app.setName(profile === 'production' ? 'Capture Browser' : 'Capture Browser (dev)')`
   (or the existing product name for production).
4. `app.setPath('userData', paths.userData)` and create it with `0700`.

Consequences:

- Each profile has its own single-instance lock, so a dev instance and a packaged production
  instance can run at the same time.
- Every existing `app.getPath('userData')` consumer (browser session, preferences, omnibox DB,
  `captures/`, `capture-temp/`, agent runs/policy/provider, agent dir) moves automatically; no
  per-store edits are needed beyond the early `setPath`.
- Desktop ports come from `defaultPorts(profile, 'desktop')`.
- The backend spawn environment adds `BMR_PROFILE` and `BMR_HOME`; on `vfs:connected` the host
  verifies the reported profile equals the expected profile. A mismatch marks the backend
  unavailable and suppresses restarts, because it is a configuration error rather than a crash.
- The development window title and menu show the dev identity.

`sessionData` keeps its default under the new `userData`; no separate cache split is needed.

### D7: Behavior confinement (Gate 4)

- **Archive**: the development profile ignores `mediaArchiveTarget` from `config.json` and always
  uses `<home>/development/archive`. Archive status reports a configuration error when the stored
  target differs. Production behavior is unchanged.
- **Keychain**: provider secrets use service name
  `com.capturebrowser.pi.provider[.<profile>]`; production keeps the existing name (so existing
  entries keep working), development and test get suffixed names.
- **UI**: settings shows profile, data home, workspace, and ports; the shell shows a development
  badge. The backend startup log prints the same values.
- **Extension**: build-time profile selects endpoint defaults; storage keys are prefixed with the
  profile; the WXT dev browser profile defaults to `<home>/development/extension-profile`
  (overridable with `CHROME_PROFILE_PATH`). The existing fixed dev manifest key already gives the
  dev extension a distinct ID.
- **Purge/trash/archive tasks** act on the admitted workspace and fixed archive only; no extra
  gate is needed once D4 holds.

### D8: Migration

`pnpm data:migrate` runs a TypeScript script (`scripts/data/migrate.ts`) under `tsx` at the repo
root. It operates on a requested data home (`BMR_HOME`) and the legacy locations.

Sequence:

1. Acquire `<home>/migration.lock` (PID, timestamp). Abort if present and alive.
2. Refuse if any backend health endpoint answers on the production or development ports, or if
   the workspace contains `vfs.db-wal`/`vfs.db-shm` with recent activity. Print how to stop it.
3. Detect sources: legacy launcher config → its `workspacePath` (default `~/.vfs-workspace`), and
   the legacy Electron `~/Library/Application Support/desktop` (platform-derived).
4. `--dry-run`: print the detected sources, destinations, volume comparison (`statfs` device),
   planned mode (rename vs copy), free-space check, and verification plan; exit.
5. Create the production skeleton (`layout.json`, `production/profile.json`, directories `0700`).
6. Workspace: same device → `rename`; different device → copy with progress, then verify. Copy
   mode keeps the source until the operator confirms (default) so rollback is possible; rename
   mode keeps sources only via the printed rollback move.
7. Legacy user data: copy (not move) into `production/user-data`; the source directory is never
   deleted.
8. Verify: file count and total bytes for `blobs/`; sampled SHA-256 of at least 20 blobs (or all
   if fewer); `PRAGMA integrity_check` and `PRAGMA quick_check` on the copied database before
   writing the marker and launcher.
9. Write the production marker and `production/launcher.json` pointing at the migrated workspace.
   Preserve the original launcher file as `config.json.legacy` inside the production subtree, and
   write a compatibility launcher at the legacy path whose `workspacePath` points at the migrated
   workspace (so a pre-migration build does not silently create a new empty `~/.vfs-workspace`).
10. Record each completed step in `<home>/migration-state.json` and print the report and
    rollback commands.

`--resume` continues from the recorded steps and refuses a non-empty destination unless it
matches the recorded partial state. A second run after success detects the completion record and
makes no changes.

Verification failures stop before the launcher/marker switch; the old launcher stays effective.
Rollback instructions: stop the app, move the production workspace back to the recorded source,
restore `config.json.legacy` over the compatibility file, move `production/user-data` back if
desired, remove the production subtree metadata. Nothing is deleted automatically.

### D9: Development seeding and tooling

Root scripts under `scripts/data/` (TypeScript, `tsx`), sharing `vfs`'s profile module:

- `dev:setup` — creates the development subtree, `profile.json`, marker, launcher, default
  `workspace/config.json`, `archive/`, and `extension-profile/`. Idempotent; fixes missing pieces
  without touching existing data.
- `dev:seed [--ai] [--reset]` — refuses to run while the development backend answers on its
  ports. Generates fixtures and ingests them in-process through `VFSAPI.saveFile` against the
  development workspace (hash, dedupe, thumbnails, metadata, ingest hook), then writes
  representative state through the SQLite API (classification fields, tags/aliases/pinned,
  starred/notes, a trashed item, queued/completed/failed tasks, classification paused in config).
  `--reset` runs the guarded reset first. `--ai` enqueues classify tasks instead of writing
  AI fields, so a later dev run with Ollama can process them.
- `dev:doctor` — prints profile, home, workspace, launcher, ports, marker, and migration state;
  exits non-zero on marker/containment/port/launcher mismatches.
- `dev:reset` — resolves the development subtree with `realpath`, then asserts: basename is
  `development`, parent is the data home, the subtree marker is `development`, the path is not the
  home/root/user home, and no workspace inside carries a non-development marker. Deletes only that
  subtree.

Fixture generation (`scripts/data/fixtures.ts`) uses the bundled `sharp` (`sharp` moves to root
`devDependencies`, same major as `vfs`). Fixed pixel buffers, dimensions, fonts/labels, encoder
options, and no metadata produce identical bytes for the same sharp version. JPEG, PNG, WebP, and
GIF come from sharp encoders; BMP is written by a small uncompressed 24-bit encoder over
`sharp(...).raw()` pixels because sharp has no BMP output. Videos and audio reuse
`packages/desktop/fixtures/{sample,video-only}.mp4` and `audio-only.m4a`.

Seed media is catalogued with fixed source URLs/domains (e.g. `https://images.example.com/...`),
capture times spread over several days, and a deterministic mix of classified/unclassified states.

`pnpm dev` runs `dev:setup` first (cheap, idempotent) and prints a hint to run `dev:seed` when the
development workspace is empty. Seeding is never automatic, to keep startup fast and predictable.

### D10: Extension and UI changes

- New `packages/extension/src/shared/profile.ts` exports the build profile
  (`__BMR_PROFILE__` defined by `wxt.config.ts` from `BMR_PROFILE`, default `production`) and the
  derived WS/HTTP base URLs. The six current hardcoded sites (`file-manager`, `vfs-ws-client`,
  `assembly-client`, `http-upload`, offscreen health, media-browser URL helper) import it.
- The WS client appends `?profile=` and treats close code `4403` as a terminal mismatch state:
  show both profiles, do not auto-reconnect, offer manual retry. The side panel/options show the
  reported profile after connect.
- Storage keys get a `bmr.<profile>.` prefix so an unpacked dev extension sharing an ID with a
  store build cannot read production-side UI state.
- `ui` settings gains a "Data & profile" section fed by the preload bridge and backend health:
  profile, data home, workspace, ports, marker status; the shell adds a dev badge.

### D11: Tests

- `vfs`: profile resolution, path derivation, marker/admission matrix, `4403` handshake, health
  and upload profile gate, port defaults. Transport tests configure an explicit profile; existing
  lenient tests remain valid.
- `app`: workspace precedence and admission for CLI/env/launcher/default sources; launcher path;
  archive confinement; refusal exits without starting transports.
- `desktop`: spawn environment includes profile/home/ports; handshake mismatch stops restarts.
  Most main-process code stays untested as today; keep the pure profile helpers testable.
- `scripts`: migration dry-run, non-empty destination refusal, resume, rollback report using
  temporary homes; fixture determinism (generate twice, compare hashes); reset guards.
- `vitest.config.ts` sets `BMR_PROFILE=test`; helpers create `<tmp>/.../test/workspace` with a
  `test` marker. Tests never read `BMR_HOME` or the home directory.

## Risks / Trade-offs

- **Default dev experience changes**: a fresh dev run has an empty library until seeding. →
  `pnpm dev` runs `dev:setup` and prints the seed hint; `dev:doctor` explains an empty workspace.
- **5.5 GB move**: same-volume rename is instant but fails across volumes without space. → dry
  run reports device and free space; copy mode verifies before switching and keeps the source.
- **Pre-migration builds after migration**: the workspace path disappears and old code would
  recreate an empty `~/.vfs-workspace`. → keep `config.json.legacy`, write a compatibility
  launcher at the legacy path pointing at the migrated workspace, and note in the report that
  older builds should not be used.
- **Interrupted migration**: partial destination could look usable. → `migration-state.json`,
  explicit `--resume`, and no marker/launcher write until verification passes.
- **Production workspace nested in `development/`**: the matrix allows production workspaces
  anywhere, so `dev:reset` could delete real data. → reset scans the subtree for non-development
  markers and aborts if any workspace inside is not development.
- **Sharp determinism**: encoded bytes can change with libvips/sharp versions. → the spec scopes
  determinism to the same machine and code version; tests compare within one run; fixture inputs
  and options are fixed.
- **Port overrides**: allow bypassing the port split. → the profile handshake is independent of
  the port, so a mismatched client still gets `4403`/`403`; doctor reports non-default ports.
- **Extension same-ID storage**: an unpacked dev extension could share UI state with a store
  build if the ID matched. → profile-prefixed storage keys and the existing fixed dev manifest
  key.
- **Packaged dev profile**: running the packaged app with `BMR_PROFILE=development` is allowed
  for testing; it is confined by the same gates, so the risk is only confusion. → dev identity is
  visible in the title, menu, and settings.
- **SQLite native module**: seeding runs under Node, while the desktop uses
  `better-sqlite3-electron`; the aliasing is unchanged, so the seed script uses the Node build
  from `vfs` and never runs inside Electron.

## Migration Plan

1. Land the profile module, admission, transport gates, desktop identity, extension endpoints,
   scripts, and tests in one change. The new runtime no longer reads the legacy launcher path.
2. On this machine (5.5 GB workspace, 477 MB user data):
   `pnpm data:migrate --dry-run` → quit any running app/backend → `pnpm data:migrate` →
   confirm verification report → `pnpm dev:setup` → `pnpm dev:seed` → `pnpm dev:doctor`.
3. Launch the packaged app and confirm the production library, sessions, and preferences appear
   under `~/.capture-browser/production`.
4. Run a development session and confirm ports 9765/9766 (standalone) or 18775/18776 (desktop),
   the dev badge, the seeded library, and refusal when pointing `VFS_WORKSPACE` at the production
   workspace.
5. Release notes mark the path move as breaking and include the rollback recipe printed by the
   migration.

Rollback (printed by the migration): stop the app; move
`<home>/production/workspace` back to the recorded source path; restore
`<home>/production/launcher.legacy` (or the platform `config.json.legacy`) to the legacy launcher
path; move `production/user-data` back to the legacy user data directory if the old build is
needed; delete `<home>/layout.json`, `<home>/production/profile.json`, and
`<home>/migration-state.json`. No source data is deleted by the migration itself.

## Open Questions

None blocking. The following are intentionally deferred:

- Whether packaged builds should offer a UI profile switch. Current design only honors
  `BMR_PROFILE` at launch; a switch would require a restart and is out of scope.
- Whether migration should also copy the legacy `captures/` browser-session screenshots into the
  media library. They move with `user-data/` and remain non-library data.
- Windows/Linux migration behavior beyond path derivation; macOS is verified first.
