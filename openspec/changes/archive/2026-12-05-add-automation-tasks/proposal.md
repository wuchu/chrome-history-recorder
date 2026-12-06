## Why

The desktop can run AI work only through manual chat, and unattended work only through the media-archive copy job. Users who want recurring AI work (daily media digest, weekly cleanup suggestions, organization routines) must remember to open Copilot and repeat themselves. This change introduces an independent "自动任务" module where a task is a persistent AI conversation plus its own trigger, without touching the deterministic media-archive pipeline.

## What Changes

- Add a desktop automation module: task definitions persisted in SQLite (`automation_tasks`, schema v6), each bound 1:1 to a chat thread.
- A task carries a name, a natural-language prompt, a provider/model selection, one or more triggers, an enabled flag, and a fixed workspace-only tool policy.
- Creating a task creates its thread; every run appends a user message and turn to that task's thread, so existing history, activity, tool timeline, and streaming UI are reused.
- Add manual run ("立即运行") with single-flight semantics: a task that is already running is not started twice.
- Add schedule triggers: repeat every N minutes, or daily at `HH:mm` in local time. `nextRunAt` persists so restarts do not drift; one overdue catch-up run is allowed.
- Add exactly one event trigger: `file:captured` emitted by the app backend when a captured file is stored. Events are coalesced per task over a short debounce window and injected into the run as a structured trigger-context block.
- Execution policy: automation runs only when no blocking agent run exists. A trigger that fires while busy is recorded as a pending batch and retried on the next scheduler tick; a stale pending batch expires.
- Unattended runs are forced to auto permission with the workspace read-only tool set (no browser/media-write tools, no approval prompts).
- Add a new 自动任务 section to the desktop rail: task list, create/edit, enable/disable, run now, open conversation, last-run status.
- No changes to media archive, classify/rename queues, or the app-backend scheduler. Archive migration to this module is explicitly out of scope.

## Capabilities

### New Capabilities

- `desktop-automation-tasks`: task definitions, thread binding, schedule and `file:captured` triggers, execution policy, IPC surface, and the 自动任务 UI.

### Modified Capabilities

- `desktop-global-navigation`: adds 自动任务 as a fifth section destination beside 媒体库 / 标签 / 任务 / 设置.

## Impact

- `packages/desktop/src/automation/` (new): types, task store, scheduler, service.
- `packages/desktop/src/agent/run-store.ts`: schema migration v6 for `automation_tasks`.
- `packages/desktop/src/copilot/copilot-manager.ts`: send into an explicit thread without switching the active thread.
- `packages/desktop/src/main.ts`: wiring, backend event routing, per-task run config, automation tool policy.
- `packages/desktop/src/ipc/contract.ts`, `packages/desktop/src/preload.ts`: automation IPC types and bridge.
- `packages/ui/src/sections/automations/` (new), rail/navigation, shell styles.
- `packages/ui/test/`, `packages/desktop/test/`: store, scheduler, thread-send, IPC, and UI tests.
- No changes to `packages/app`, `packages/vfs`, `packages/ai`, or the media-archive module.
