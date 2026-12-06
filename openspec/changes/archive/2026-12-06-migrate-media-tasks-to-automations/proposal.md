## Why

The desktop app still carries a special AI task mode: a separate classify/rename task queue with its own console, pause switches, concurrency limits, prompt-template editors, auto-enqueue on ingest, and duplicated controls in the extension Options page. That mode predates the 自动任务 module and forces users to learn a second scheduling model for what is conceptually the same thing: run media tagging and renaming when files are captured.

This change removes that special mode and turns tagging/renaming into two standard, trigger-based automation tasks. A new batch `process_media` tool lets automation runs invoke the existing Ollama vision processing for captured hashes, while the automation module keeps owning triggers, runs, threads, and status.

## What Changes

- Add an app RPC and desktop agent tool `process_media(hashes, actions)` that runs the existing classify/rename vision logic for a bounded batch, applies media eligibility, writes tags and display filenames, and returns a per-hash summary.
- Grant automation runs the `process_media` tool; they still receive no generic media mutation tools (no `tag_media`, `rename_media`, browser, or workspace writes).
- Seed two standard automation tasks once per installation when a provider/model is available: 「自动打标签」 and 「自动重命名」, both triggered by `file:captured`, enabled, editable, and deletable like any other automation task.
- Remove the desktop AI task console from 任务; that section becomes archive-only.
- Remove the extension Options AI task surfaces: task console, queue maintenance, prompt-template editors, per-type concurrency, and media requeue AI actions.
- **BREAKING** Remove the app classify/rename scheduler and auto-enqueue on ingest. On first startup after upgrading, pending/processing classify/rename tasks are marked `skipped` with a migration reason.
- Keep the VFS `tasks` table/API and `classifyStatus` media filters as legacy storage; removing them is a separate follow-up.

## Capabilities

### New Capabilities

- `media-ai-processing`: the `process_media` batch operation used by automation runs — eligibility, Ollama classify/rename, write-back, limits, and result reporting.

### Modified Capabilities

- `desktop-automation-tasks`: seeded default media tasks as ordinary automation tasks; automation tool access changes from read-only-only to read-only workspace plus `process_media`.
- `desktop-options-console`: 任务 section is archive-only; 自动任务 keeps the standard task list including seeded defaults; queue-count live updates leave the 任务 section.
- `desktop-global-navigation`: 任务 destination content becomes archive-only.
- `app-task-scheduler`: classify/rename scheduling, auto-enqueue, pause intent, and queue maintenance requirements are removed; the archive runner is unaffected.
- `ai-auto-rename`: rename becomes a `process_media` action instead of a task type; task independence requirements are removed.
- `ai-media-eligibility`: eligibility is evaluated by `process_media` rather than by queue enqueue/claim.
- `task-queue`: remove scheduler-claiming, pause/requeue/rescan, and queue-status-event requirements; keep the multi-type storage model, persistence, and recovery as legacy.
- `extension-classify-controls`: remove all DevTools/media AI queue controls.
- `extension-options-config`: remove AI task queue, prompt-template, and per-type control requirements; keep status, Ollama connection, archive, and other settings.

## Impact

- `packages/app`: new `processMedia` external handler; scheduler/AI enqueue removed from bootstrap; task-skip migration; tests updated.
- `packages/desktop`: new `process_media` tool manifest/handler; automation run tool set and tool guard; default-task seeding and seed marker in app preferences; scheduler state removed from RPC wiring where it only served classify/rename.
- `packages/ui`: `TasksPage` archive-only (already underway); remove the special default-task cards; keep the standard automation page.
- `packages/extension`: remove Options `TaskConsole`/`useTaskQueue`, queue maintenance UI, prompt-template editors, per-type controls, and requeue AI actions.
- `packages/vfs`: optional `markTasksSkipped` helper for the migration; task storage and APIs otherwise retained.
- Specs: `media-ai-processing` (new) plus the modified capabilities above.
