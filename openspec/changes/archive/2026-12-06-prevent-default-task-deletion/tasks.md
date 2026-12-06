## 1. Schema and data model

- [x] 1.1 Add agent-runs.db migration v7: `ALTER TABLE automation_tasks ADD COLUMN seed_key TEXT;` plus a partial unique index on non-null `seed_key`.
- [x] 1.2 Backfill existing rows named 自动打标签 and 自动重命名 with `classify` and `rename` in the same migration.
- [x] 1.3 Add `seedKey` to `AutomationTask`/`AutomationTaskRow` mapping and expose it on `AutomationTaskView`.

## 2. Store and seeding

- [x] 2.1 Let `AutomationTaskStore.create` persist `seedKey` for internal seeding callers only.
- [x] 2.2 Refuse `AutomationTaskStore.delete` for rows with a non-null `seedKey` and throw a dedicated protected-task error.
- [x] 2.3 Add a `getBySeedKey` lookup to `AutomationTaskStore`.
- [x] 2.4 Bump `AUTOMATION_SEED_VERSION` to 2 and rewrite `ensureDefaultMediaAutomations` as a reconcile pass: leave existing defaults untouched, recreate missing ones with their seed key, advance the marker only after both exist.
- [x] 2.5 Keep deferred seeding when no provider/model is available and write `seedKey` on every seeded default.

## 3. IPC surface

- [x] 3.1 Whitelist fields in the automation create handler so renderer-supplied `seedKey` is ignored.
- [x] 3.2 Map protected deletion to `{ ok: false, error: 'protected' }` without changing the task list.

## 4. Thread cascade guard

- [x] 4.1 Update `AgentRunStore.deleteChatThread` to skip threads referenced by an automation task with a non-null `seed_key`.
- [x] 4.2 Verify `ChatStore.createThread` new-conversation flow keeps a protected task's empty thread while still abandoning ordinary empty threads.

## 5. UI

- [x] 5.1 Add `seedKey` to the preload bridge automation task type.
- [x] 5.2 自动任务 page: show a 默认 marker for seeded defaults and omit their delete action.
- [x] 5.3 Keep edit/rename, enabled switch, run now, and open conversation unchanged; map the protected error to a readable message.

## 6. Tests

- [x] 6.1 Migration test: v6 database gains `seed_key`, default-name rows are backfilled, user rows stay null.
- [x] 6.2 Seeding tests: first-run seeds both; deferred without provider; reconcile recreates a missing default; an existing renamed/disabled default is untouched.
- [x] 6.3 Store and IPC tests: deleting a protected task is rejected; deleting a user task still works.
- [x] 6.4 Chat thread test: starting a new conversation with an empty protected thread keeps the thread and task.
- [x] 6.5 Run `pnpm test` and `pnpm lint` from the repo root and fix regressions.

## 7. Verification

- [x] 7.1 Restart the development desktop and confirm both defaults are listed after seed v2 reconciliation.
- [x] 7.2 Confirm the delete control is absent for both defaults and a direct IPC delete returns the protected error.
- [x] 7.3 Confirm an empty default-task thread plus 新对话 does not remove the task.
- [x] 7.4 Run `openspec validate prevent-default-task-deletion`.
