## 1. Persistence and Domain

- [x] 1.1 Add migration v6 to `packages/desktop/src/agent/run-store.ts`: create `automation_tasks` (id, thread_id, name, prompt, provider_id, model_id, triggers_json, enabled, tool_policy, created_at, updated_at, next_run_at) with foreign key to `chat_threads` and indexes on `(enabled, next_run_at)` and `thread_id`; bump `SCHEMA_VERSION` to 6.
- [x] 1.2 Add `packages/desktop/src/automation/types.ts`: task, trigger (`interval` / `daily` / `event`), run trigger context, status, and create/update input types with limits (name 80 chars, prompt 8000 chars, interval 1–1440).
- [x] 1.3 Add `packages/desktop/src/automation/task-store.ts`: CRUD over `automation_tasks`, trigger JSON normalization, provider/model validation against `AgentProviderSettings`, `next_run_at` recomputation, and lookup by id/thread.
- [x] 1.4 Create the bound thread on task creation, rename it when the task name changes, and keep the thread and turns when the task is deleted.

## 2. Run Execution

- [x] 2.1 Add `CopilotManager.sendMessageToThread(threadId, content, metadata)` that appends the user message and turn to the given thread, starts a run through the manager when idle, and never changes `ChatStore.activeThreadId` or the interactive queue.
- [x] 2.2 In `packages/desktop/src/main.ts` `resolveRunConfig`, handle `run.metadata.origin === 'automation'`: resolve the task by `taskId`, use its provider/model, compose the Copilot prompt with personality, skills, and workspace context, and fail with a visible message when the provider/model is unavailable.
- [x] 2.3 Restrict automation runs to `DEFAULT_PI_TOOLS` plus workspace tools; force `auto` permission mode and make `toolApproval` deny requests for automation runs instead of waiting.
- [x] 2.4 Add an automation branch to `startPrompt`/`resumePrompt` in `packages/desktop/src/agent/pi/prompt.ts` so a run states the task name, trigger, and request and asks for a concise summary.
- [x] 2.5 Implement manual run in `packages/desktop/src/automation/service.ts` with single-flight semantics and typed results (`ok`, `already-running`, `disabled`, `provider-unavailable`).

## 3. Triggers

- [x] 3.1 Add `packages/desktop/src/automation/scheduler.ts` with a 30-second tick that selects enabled tasks whose `next_run_at` is due, starts them through the run service, and persists the next occurrence (interval or next local daily occurrence).
- [x] 3.2 Implement startup catch-up: an overdue scheduled task runs at most once, then `next_run_at` advances to the next future occurrence; disabled tasks schedule nothing.
- [x] 3.3 Route `BackendManager.onEvent` `file:captured` payloads into the scheduler; ignore duplicates by hash, coalesce per task over a 10-second window, and cap batches at 50 files.
- [x] 3.4 Build the trigger-context block (event name, total/included counts, hash, MIME type, size, source domain, capture time) and prepend it to the task prompt; exclude URLs, titles, and file paths.
- [x] 3.5 Implement busy deferral and expiry: keep one pending batch per task while any agent run blocks, retry on later ticks, expire batches after 30 minutes, and record the skip.

## 4. IPC and Preload

- [x] 4.1 Add automation task types, create/update inputs, run results, and list payloads to `packages/desktop/src/ipc/contract.ts` (task view includes derived last-run status and time from its thread).
- [x] 4.2 Register IPC handlers for list/create/update/delete/run in `packages/desktop/src/main.ts`, broadcast the task list after CRUD and run lifecycle changes, and stop the scheduler on quit.
- [x] 4.3 Expose the automation bridge in `packages/desktop/src/preload.ts` and the renderer API wrapper in `packages/ui/src/`, including an `onAutomations` subscription.

## 5. UI

- [x] 5.1 Add `SectionId = 'automations'` in `packages/desktop/src/window/layout.ts`, wire the rail destination between 任务 and 设置, and add the 自动任务 title/label.
- [x] 5.2 Create `packages/ui/src/sections/automations/AutomationsPage.tsx`: task list with name, prompt summary, model, trigger summary, enabled switch, last run status/time, and empty state.
- [x] 5.3 Add the create/edit modal (name, prompt, provider/model picker, interval or daily time, event toggle) with client-side required-field validation and inline errors.
- [x] 5.4 Wire run now, delete, and open conversation; opening a task switches the chat thread and shows the chat panel.
- [x] 5.5 Add automation card styling consistent with the existing 6px section inset, disabled-task treatment, and dark/light tokens.

## 6. Tests and Verification

- [x] 6.1 Add `packages/desktop/test/automation-task-store.test.ts`: CRUD, validation errors, trigger normalization, next-run computation, rename sync, and delete-keeps-thread.
- [x] 6.2 Add `packages/desktop/test/automation-scheduler.test.ts`: interval and daily due selection, restart catch-up once, manual run not moving the schedule, busy deferral, 30-minute expiry, single flight, and batch dedupe/cap.
- [x] 6.3 Add `packages/desktop/test/copilot-thread-send.test.ts`: background send appends to the target thread, leaves the active thread unchanged, and records the automation metadata.
- [x] 6.4 Add IPC handler tests for create/run results and broadcast behavior; add jsdom tests for the automations page (list, empty state, run now, open conversation, disabled task).
- [x] 6.5 From the repo root run filtered vitest, `pnpm --filter ui build`, `pnpm lint`, and `pnpm format:check`; fix all failures.
- [x] 6.6 Verify in the development app: create a task with a model, run it manually and watch the task thread, enable the capture trigger and capture media to see one coalesced run, confirm a disabled task ignores captures, and confirm a run triggered while chat is busy stays pending until idle. Use app-window-only captures and delete them afterward.
