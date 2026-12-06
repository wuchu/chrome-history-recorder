## Why

Media archive duplicates every captured file into a second directory through a dedicated task queue, interval/concurrency controls, retry engine, and status UI. In practice the user only wants a custom location for media bytes — not a second copy managed by a background archive system. The 任务 navigation exists solely for that archive card and adds a module the user does not use.

This change replaces archive with a direct, configurable media storage root: media blobs are written to a custom directory (for example a mounted NAS volume) when configured, while SQLite metadata, configuration, and thumbnails stay in the local workspace. The archive engine and the 任务 destination are removed.

## What Changes

- **BREAKING** Remove the media archive module: archive worker, `archive` task production/claiming, interval/concurrency/enabled settings, activation baseline/cursor state, status/progress UI, archive RPCs/events, and the extension Tasks archive card.
- Add a `mediaStoragePath` runtime setting (default empty) as the custom blobs root. Empty uses `<workspace>/blobs`; a custom value stores files directly as `<root>/<hash>.<ext>`.
- Keep `vfs.db`, `config.json`, and `thumbnails/` in the local workspace; never place SQLite on the mounted volume.
- Blob writes use a temporary file inside the storage root and an atomic rename; reads resolve against the configured root.
- Add a 「媒体存储目录」 card to 设置 › 存储与数据 in both desktop and extension Options: path input, existence/writability validation, current/default path, a warning that existing blobs are not migrated, and a forced restart prompt after saving a different path.
- **BREAKING** Remove the 任务 destination from the desktop rail and delete the tasks page. The rail becomes 首页, 媒体库, 标签, 自动任务, 设置.
- Extension Options loses its Tasks section; the media storage directory lives in Settings.
- Migration: a non-empty `mediaArchiveTargetPath` becomes `mediaStoragePath`; archive settings are dropped; pending/processing `archive` tasks are marked `skipped` on startup.
- If the configured root is missing or unwritable, capture and metadata writes that need a blob SHALL fail with an explicit storage-unavailable error; no local fallback or background spool.
- Existing media in the old blobs directory is not moved automatically; the settings card warns the user to copy `blobs/*` into the new root manually.

## Capabilities

### New Capabilities

- `media-storage-root`: custom blob directory configuration, default layout, validation, atomic writes, restart semantics, unavailable-root errors, and the manual-migration warning.

### Modified Capabilities

- `media-archive-sync`: retired; all archive requirements removed.
- `desktop-global-navigation`: five rail destinations; 任务 removed; browser/section lists updated.
- `desktop-options-console`: four console sections; settings hosts the media storage card; live-update and theme lists drop 任务.
- `extension-options-config`: Tasks section removed; Settings hosts the media storage directory card; archive card requirements removed.
- `app-config-store`: media archive configuration replaced by `mediaStoragePath`; archive fields removed and legacy target migrated.

## Impact

- `packages/vfs`: `BlobStorage` accepts a custom root and places temporary files on the same filesystem; workspace setup no longer assumes blobs always live under the workspace.
- `packages/app`: bootstrap resolves the media storage root from config; archive worker removed; startup migration skips legacy archive tasks; config types/defaults/migration updated; new storage-path RPC validation.
- `packages/desktop`: settings UI bridge/RPC wiring; section registration drops `tasks`; layout/route/preload types drop the destination.
- `packages/ui`: delete `TasksPage`/`MediaArchiveCard`; add the media storage settings card; remove archive hooks/runtime methods.
- `packages/extension`: remove the Options Tasks section and archive helpers; add the storage directory card to Settings.
- Specs: new `media-storage-root`; remove `media-archive-sync`; modify the navigation/console/extension/config capabilities above.
