## Context

Media bytes currently live at `<workspace>/blobs/<hash>.<ext>`, alongside `vfs.db`, `config.json`, and `thumbnails/`. The media archive module copies new blobs into a second configured directory (for example an SMB mount) through `archive` tasks, with a runner, activation baseline, cursor reconciliation, retry/backoff, interval/concurrency settings, status UI, and an extension Options card. The 任务 rail destination exists only for that archive card.

The user does not need a second managed copy. They want the configured mounted directory to be the media storage location itself: new files go there directly, and the archive task system plus the 任务 module disappear.

`vfs.db` uses SQLite with WAL/shared-memory files; the VFS code explicitly warns against placing it on a network share. Therefore the workspace (metadata, config, thumbnails) must stay local, and only blob files should move to the mounted directory.

## Goals / Non-Goals

**Goals:**

- Store media blobs directly in a user-configured directory, defaulting to `<workspace>/blobs`.
- Keep SQLite metadata, configuration, and thumbnails in the local workspace.
- Remove the archive worker, `archive` tasks, archive settings/state, archive RPCs/events, and archive UI (desktop and extension).
- Remove the 任务 rail destination and tasks page; the rail becomes 首页, 媒体库, 标签, 自动任务, 设置.
- Move the directory configuration into 设置 › 存储与数据 in both desktop and extension Options.
- Require a restart after changing the directory and warn that existing blobs must be moved manually.
- Fail explicitly when the storage root is missing or unwritable.

**Non-Goals:**

- Migrating existing blobs automatically, copying them, or maintaining multiple blob roots per file.
- Storing SQLite or thumbnails on the mounted directory.
- Keeping archive behavior under another name or rebuilding a background sync queue.
- Changing media hashing, naming, library queries, trash semantics, or export.
- Removing dead classify/rename pause/concurrency config fields (separate cleanup).

## Decisions

### Separate blob root, shared single root

Add `mediaStoragePath` to the app config. Empty means `<workspace>/blobs`; non-empty means files are stored directly as `<mediaStoragePath>/<hash>.<ext>`. `BlobStorage` receives an explicit root: default `workspacePath/blobs` with temp files in `workspacePath/.tmp`, custom path with temp files in `<mediaStoragePath>/.tmp` so the atomic rename stays on one filesystem.

There is no enabled flag. A configured path is active; clearing it returns to the default. This matches the user's model: “a custom blobs storage path”.

Alternative considered: set the whole VFS workspace to the mount. Rejected because SQLite/WAL on SMB or removable volumes is unsupported by the existing code and risks corruption.

### No per-file roots and no automatic migration

Changing the root switches the single active blob location for new writes and reads. Existing blobs stay where they were and become unavailable through the app until the user manually copies them (`blobs/*` → new root). The settings card shows a persistent warning when a non-default root is configured, naming the old location.

Alternative considered: a `blob_root` column per file for mixed local/mounted reads. Rejected as a much larger schema and migration effort the user explicitly does not want.

### Restart is mandatory after changing the path

Saving a different path persists it and returns `restartRequired`. The UI shows a non-dismissible modal with 立即重启 (restart the backend). Until the restart, the old root remains active. If the restart fails, the modal shows the error and keeps the old root serving files. Clearing the path uses the same flow.

### Validation at save and at startup

The path must be absolute, exist, be a directory, be writable, and not be a filesystem root. The app does not create it. At startup, an invalid configured root is logged and blob operations fail with a storage-unavailable error; the settings card surfaces the failure and lets the user correct it.

When the root is unavailable, capture fails with an explicit error. No local fallback, spool, or archive-like retry is introduced.

### Archive removal and legacy task migration

Delete the archive worker, its state file usage, archive task production, archive RPCs/events, and all archive UI. On startup, `pending`/`processing` `archive` tasks are marked `skipped` with a “媒体归档已移除” reason; completed history remains queryable in legacy task storage. `media-archive-state.json` is ignored and left untouched.

### Config migration

`mediaArchiveTargetPath`, when non-empty, becomes `mediaStoragePath` (the user treats it as merely a stored path). `mediaArchiveEnabled`, `mediaArchiveIntervalMinutes`, and `mediaArchiveConcurrency` are dropped. The extension config mirror returns `mediaStoragePath` instead of the archive fields.

### Settings placement

Both desktop and extension Options put the 「媒体存储目录」 card in Settings (desktop: 存储与数据 tab). The card shows the current effective path, the default, validation errors, the restart prompt, and the manual-move warning. The existing workspace path card stays separate.

## Risks / Trade-offs

- [Old media becomes unavailable after switching] → Persistent warning plus explicit copy instructions; switch back or copy files to restore access.
- [NAS latency or unmount during writes] → Temp file + atomic rename inside the root; failed writes surface immediately; thumbnails and metadata stay local.
- [Forced restart interrupts an active run or capture] → The modal explains the restart; existing automation runs are recovered as interrupted by the existing run recovery.
- [Single active root is less flexible than per-file roots] → Simpler schema and UX; mixed local/mounted history is explicitly out of scope.
- [Extension UI drift] → Apply the same card via the app config RPC in both surfaces.

## Migration Plan

1. Add `mediaStoragePath`, config defaults/migration, and a validated `setMediaStoragePath` RPC.
2. Extend `BlobStorage` with an explicit root and temp directory; resolve the root in app bootstrap.
3. Add the media storage card to desktop Settings 存储与数据 and extension Settings, including restart modal and migration warning.
4. Remove archive worker/state/RPCs/events/settings, archive UI, and extension Tasks; mark legacy archive tasks skipped.
5. Remove the `tasks` rail destination/page and section plumbing.
6. Build/test all packages; verify in an isolated profile that a custom temp root receives `<hash>.<ext>`, metadata/thumbnails stay local, restart switches the root, and an unavailable root fails capture explicitly.

Rollback: set `mediaStoragePath` back to empty (restore workspace/blobs) or the previous root. Files written under the temporary root remain there and must be copied back manually.

## Open Questions

- Should the settings card offer a “复制现有 blobs 到新目录” helper? Recommended: no in this change; manual copy plus warning only.
- Should the restart modal allow “稍后重启”? The user asked for a forced prompt; the design keeps it blocking until restart succeeds or the user cancels by leaving the old path active (the new path stays saved but inactive). Implementation can decide the exact secondary action without changing the requirement.
