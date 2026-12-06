## 1. Configuration and RPC

- [x] 1.1 Add `mediaStoragePath` (default empty) to `AppConfig`, defaults, normalization, and the desktop/extension config mirror; migrate a non-empty `mediaArchiveTargetPath` into it and drop the archive fields
- [x] 1.2 Add a `setMediaStoragePath` RPC that trims and validates the path (absolute, existing, directory, writable, not filesystem root), persists it, and returns `restartRequired`
- [x] 1.3 Remove the archive config/status/run RPCs (`getMediaArchiveStatus`, `updateMediaArchiveConfig`, `runMediaArchiveNow`) and their runtime/UI helpers
- [x] 1.4 Add tests for config migration/defaults and path validation (relative, missing, file, unwritable, filesystem root, valid custom path)

## 2. Blob storage root

- [x] 2.1 Extend `BlobStorage` to accept an explicit blob root and temp directory: default `<workspace>/blobs` + `<workspace>/.tmp`, custom `<mediaStoragePath>` + `<mediaStoragePath>/.tmp`
- [x] 2.2 Resolve the storage root in app bootstrap, validate/log an invalid configured root at startup, and pass the root to `BlobStorage`
- [x] 2.3 Verify atomic writes stay inside the custom root and failed writes clean up the temp file
- [x] 2.4 Add tests for default/custom roots, missing-root read/write failures, and atomic rename behavior

## 3. Remove the archive engine and task surface

- [x] 3.1 Delete the media archive worker/state module, its bootstrap start/stop/enqueue/restore hooks, and the development fixed-target confinement
- [x] 3.2 On startup, mark pending/processing `archive` tasks `skipped` with a “媒体归档已移除” reason
- [x] 3.3 Delete `TasksPage`, `MediaArchiveCard`, archive hooks/runtime methods/events, archive types, and the `tasks` page entry/build target
- [x] 3.4 Remove the `tasks` section id from desktop routes, section views, layout/preload contracts, and window section plumbing
- [x] 3.5 Remove the 任务 destination from the desktop rail and title/section lists; verify the rail shows 首页, 媒体库, 标签, 自动任务, 设置
- [x] 3.6 Remove the extension Options Tasks section, archive card, archive runtime helpers, and Messages section; keep Overview, Media Library, Tags, Settings

## 4. Settings card

- [x] 4.1 Add a 「媒体存储目录」 card to desktop 设置 › 存储与数据: current effective path, default `<workspace>/blobs`, path input, validation errors, manual-migration warning, and save
- [x] 4.2 After saving a different path, show a restart prompt and call the backend restart action; keep the old root active until the restart succeeds
- [x] 4.3 Add the same media storage directory card to extension Options Settings through the app config RPC
- [x] 4.4 Add UI tests for validation, warning copy, restart prompt, and the removed Tasks/任务 surfaces

## 5. Verification

- [x] 5.1 Run builds for vfs, app, ui, desktop, and extension; run affected vitest suites
- [x] 5.2 Run `pnpm lint` and fix new issues
- [x] 5.3 In an isolated profile, set a temporary custom storage root, restart, capture a file, and verify `<root>/<hash>.<ext>` is written while `vfs.db` and thumbnails stay in the local workspace
- [x] 5.4 Verify invalid/unmounted roots reject the save or fail capture explicitly, the manual-migration warning appears, and old media reports missing blobs until copied
