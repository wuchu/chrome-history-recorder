## Why

The two seeded defaults, 自动打标签 and 自动重命名, are system-level media automations that users rely on always existing. Today they can be deleted through the normal delete action, and an empty task thread can be silently abandoned by "new conversation", which cascades into deleting the task. A development install has already lost 自动重命名 this way with no trace, and the seed marker prevents it from coming back.

## What Changes

- Give the seeded defaults a persistent seed identity and make them **deletion-protected**: the task store rejects deleting them, and the IPC surface reports a protected error.
- Keep every other action unchanged for these tasks: edit, rename, disable, run now, open conversation (only deletion is forbidden).
- Close the cascade bypass: creating a new conversation SHALL NOT abandon a thread bound to a protected task, so the task cannot disappear as a side effect.
- Bump the seed marker to version 2 and reconcile on upgrade: a missing protected default is recreated once, while existing renamed/edited/disabled defaults are left untouched.
- Backfill seed identity for existing installs by matching the two default names once during migration.
- 自动任务 page hides the delete action for protected tasks and identifies them as defaults, but keeps all other controls.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-automation-tasks`: default tasks are deletion-protected, seeding reconciles missing defaults, the task surface omits delete for protected rows, and the IPC delete surface reports protected errors.
- `desktop-chat-threads`: new-conversation abandonment exempts threads bound to protected automation tasks.

## Impact

- `packages/desktop/src/agent/run-store.ts`: schema migration adds the seed identity column and backfills existing default rows.
- `packages/desktop/src/automation/types.ts`, `task-store.ts`, `defaults.ts`, `ipc.ts`: protection metadata, delete guard, seed version 2 reconciliation.
- `packages/desktop/src/copilot/chat-store.ts`: guarded empty-thread abandonment.
- `packages/ui/src/sections/automations/AutomationsPage.tsx` and bridge types: hide delete for protected tasks, show a default marker.
- Tests under `packages/desktop/test/` for seeding, deletion guard, thread abandonment, and IPC behavior.
- No changes to the media pipeline, scheduler, or task run policy.
