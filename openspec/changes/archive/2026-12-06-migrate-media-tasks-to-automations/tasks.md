## 1. Stage 1 — media processing tool

- [x] 1.1 Add a `processMedia` app RPC that accepts `hashes` and `actions`, dedupes and caps the batch at 50, checks eligibility/trash/unknown hashes, runs classify and/or rename, writes tags and display filename, emits `tags:updated`, and returns per-hash results and totals
- [x] 1.2 Add tests for `processMedia`: classify batch, rename batch, both actions, dedupe/cap, ineligible/trashed skips, permanent skips, transient failures, and result summary
- [x] 1.3 Add a `process_media` agent tool manifest and handler in `packages/desktop/src/agent/tools/media-tools.ts` that calls the app RPC and summarizes results
- [x] 1.4 Add `process_media` to automation run tools and the agent policy allowlist; keep it out of preset chat tool groups and do not expose generic media write tools
- [x] 1.5 Add desktop tests for the tool manifest, handler argument validation, and automation tool set

## 2. Stage 1 — default tasks and desktop cleanup

- [x] 2.1 Add an `automationSeedVersion` preference (default 0) and an idempotent seeder that creates 自动打标签 and 自动重命名 as standard tasks with `file:captured` triggers, enabled, bound threads, and prompts that call `process_media`
- [x] 2.2 Defer seeding when no provider/model is available and retry on startup, provider settings change, or automations list request; never recreate deleted defaults
- [x] 2.3 Remove the `DefaultMediaTasks` component and restore `AutomationsPage` to the standard automation list (no built-in cards or queue controls)
- [x] 2.4 Keep `TasksPage` archive-only with the media archive card and its live summary
- [x] 2.5 Update UI tests: automations page again covers standard user tasks; tasks page stays archive-only; remove tests for the built-in default cards

## 3. Stage 2 — remove the special engine

- [x] 3.1 Add `markTasksSkippedByType(taskTypes, reason)` to the VFS API and run it once at app startup for `classify` and `rename`, marking `pending`/`processing` rows `skipped`
- [x] 3.2 Remove classify/rename auto-enqueue from the ingest hook and stop constructing/starting the app scheduler
- [x] 3.3 Remove classify/rename task RPCs from the app external handler (enqueue/requeue/retry/clear/pause/start classification) while keeping config, workspace, archive, Ollama, and media RPCs
- [x] 3.4 Delete the app scheduler implementation and its classify/rename handler wiring; remove related app tests or rewrite them for the migration
- [x] 3.5 Remove the extension Options AI task cards, queue maintenance UI, prompt-template editors, per-type controls, and their hooks/runtime usage
- [x] 3.6 Remove extension media quick actions that requeue classification or regenerate AI filenames
- [x] 3.7 Keep the VFS `tasks` table/API and `classifyStatus` filters as legacy storage; document them as no longer produced
- [x] 3.8 Update extension/app tests and snapshots affected by the removed controls

## 4. Verification

- [x] 4.1 Run `pnpm build:ui`, the extension build, and the app/desktop/ui vitest suites for the changed areas
- [x] 4.2 Run `pnpm lint` and fix new issues
- [x] 4.3 In a development profile, verify a captured file triggers both seeded tasks, `process_media` writes tags/display filename, only one processing path runs, and pending legacy tasks show `skipped`
- [x] 4.4 Verify the extension Options Tasks section shows only the media archive card and no AI queue/prompt/scheduler controls

## 5. End-to-end follow-ups

- [x] 5.1 Auto-approve automation tool calls; the policy guard and run tool set remain the enforcement boundary
- [x] 5.2 Raise the `process_media` backend request timeout to 600 seconds and the Ollama vision request timeout to 180 seconds
- [x] 5.3 Verify end-to-end with an isolated test profile: capture triggers both default tasks, `process_media` writes tags (`红色`, `圆形`, …) and a display filename, and no legacy queue work runs
