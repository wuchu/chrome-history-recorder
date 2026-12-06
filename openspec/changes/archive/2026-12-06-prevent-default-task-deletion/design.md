## Context

`automation_tasks` rows are bound one-to-one to `chat_threads` with `ON DELETE CASCADE`, and `ChatStore.createThread` abandons the active thread when it has zero messages. That means an empty default-task thread can be deleted by pressing 新对话, silently removing the task row. The seed marker (`automationSeedVersion=1` in `app-preferences.json`) then prevents recreation. The development profile currently has only 自动打标签 for exactly this class of reason, and the current spec explicitly allows deleting defaults.

The user decision for this change is narrow: **only deletion is forbidden**. Editing, renaming, disabling, and running the two defaults stay available.

## Goals / Non-Goals

**Goals:**

- Make the seeded defaults 自动打标签 and 自动重命名 impossible to delete through any code path.
- Keep every other task action unchanged, including rename.
- Repair installs that already lost a default (the current development profile).
- Preserve user edits, renames, and disabled state of existing defaults.

**Non-Goals:**

- No protection against editing, renaming, disabling, or deleting the task's conversation history by other future features.
- No change to the media pipeline, scheduler, triggers, or run policy.
- No protection for user-created tasks.

## Decisions

### 1. Persist a `seed_key` origin column instead of matching names

Add `seed_key TEXT` to `automation_tasks` (schema migration v7) with values `classify` / `rename`, plus a partial unique index so at most one row per default exists. Names cannot be the identity because renaming a default stays allowed.

- Migration v7: `ALTER TABLE automation_tasks ADD COLUMN seed_key TEXT;` then backfill `seed_key='classify'` / `'rename'` for rows whose name is exactly 自动打标签 / 自动重命名 (one-time, before any rename protection exists).
- Alternative considered: store a `{seedKey: taskId}` map in `app-preferences.json`. Rejected: it can drift from the database after resets and is harder to enforce inside the store.

### 2. Enforce protection in the store, surface it through IPC

`AutomationTaskStore.delete(id)` refuses when `seed_key` is not null and throws a dedicated error. The IPC remove handler maps it to `{ ok: false, error: 'protected' }`. The UI hides the delete action for protected rows, but the store guard is the real boundary.

### 3. Guard the thread-abandonment cascade at the database owner

`AgentRunStore.deleteChatThread` adds `AND NOT EXISTS (SELECT 1 FROM automation_tasks WHERE thread_id = ? AND seed_key IS NOT NULL)`. This closes the 新对话 path for every current and future caller without a new dependency between `ChatStore` and the automation store. User-task threads keep the existing cascade behavior.

- Alternative considered: a callback injected into `ChatStore`. Rejected: only covers `createThread`, leaves direct store callers unguarded.

### 4. Seed version 2 reconciles instead of one-shot seeding

`AUTOMATION_SEED_VERSION` becomes 2. Reconciliation runs whenever the marker is below 2 and a provider/model is available:

- For each definition, look up by `seed_key`. If present, leave the row completely untouched (name, prompt, provider, triggers, enabled state).
- If absent, create it with the seed key, default name/prompt, `file:captured` trigger, enabled, and current provider/model.
- Only then write the marker as 2. Without a provider, defer and retry later.

This repairs the current development install (recreates 自动重命名) while not re-enabling or re-editing existing rows. A rare name collision with a user task produces two same-named rows; the protected one keeps its seed identity, and names are not unique in the schema.

### 5. UI: hide delete, show a default marker, keep the rest

`AutomationTaskView` exposes `seedKey`. The 自动任务 row shows a `默认` tag for protected tasks and omits the delete button. The edit modal, enabled switch, run now, open conversation, and rename all stay. The IPC create path whitelists input fields so a renderer cannot set `seedKey` on a user task.

## Risks / Trade-offs

- [Backfill by exact name can mark a user-created same-named task as protected] → The backfill runs once during migration and only matches the two exact default names; such a task can still be edited, renamed, and disabled, only deletion is blocked.
- [A protected task's empty thread now survives 新对话 and remains in history] → This is required to keep the task; the thread is the task's conversation and is expected to appear.
- [Reconciliation creates a duplicate name if a user task already uses a default name] → Seed identity is distinct; duplicate names are allowed and only the seeded row is protected.
- [Older builds cannot open schema v7] → Same policy as previous migrations: downgrades require restoring a database backup.
- [A protected task could still lose its thread through a future direct SQL call] → The store-level guard is covered by tests; all current thread deletions go through `deleteChatThread`.

## Migration Plan

1. Ship schema migration v7 and the seed-version 2 reconciliation together.
2. On first start, existing defaults are backfilled by name; missing defaults are recreated; the marker moves to 2.
3. Rollback: revert the release; restore the pre-upgrade `agent-runs.db` because older builds reject newer schema versions.

## Open Questions

- None. The scope is fixed to deletion protection; editing and renaming remain allowed by explicit user decision.
