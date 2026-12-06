## Context

The desktop already owns a complete conversational agent stack: `ChatStore` persists threads, messages, and turns in `agent-runs.db`; `CopilotManager` maps a turn to an `AgentRun`; `AgentRunManager` enforces one blocking run; `PiAgentHost` resolves provider/model per run through `resolveRunConfig`. It also already receives app-backend events (including `file:captured`) through `BackendManager.onEvent`.

Media archiving is a separate deterministic worker in the app backend with its own interval, cursor, and copy engine. It must not be entangled with AI runs. This design adds an independent desktop-side automation module that reuses the chat runtime and leaves the archive pipeline untouched.

Constraints:

- One blocking agent run at a time remains a hard invariant.
- Unattended work must never wait on an interactive approval.
- Provider API keys stay in the macOS Keychain; tasks store only provider/model identifiers.
- All new persistence is additive; existing profiles and data must migrate in place.
- Development stays confined to the development profile.

## Goals / Non-Goals

**Goals:**

- Persist automation tasks as first-class records bound to chat threads.
- Trigger tasks manually, on an interval/daily schedule, and on `file:captured`.
- Reuse threads, turns, streaming, tool timeline, and history without a second run engine.
- Keep unattended runs read-only and non-blocking for interactive chat.
- Ship the UI, IPC, tests, and docs needed to grow this module later.

**Non-Goals:**

- Replacing or modifying media archive, classify, or rename queues.
- Cron expressions, multiple event types, webhooks, or hook scripting.
- Browser, tab, or media-write tools in automation runs.
- Per-task skill allowlists (workspace skills remain globally indexed).
- Background/hidden browser tabs for unattended navigation.
- Automatic retry of interrupted runs after a crash.

## Decisions

### Task record plus bound thread, not a separate run model

A task is a row in `automation_tasks` (name, prompt, provider/model, triggers, enabled, tool policy, next run time) plus one `chat_threads` row. Runs are ordinary turns in that thread. This reuses history, activity, streaming, and tool cards, and keeps a single source of truth for run status (the latest turn).

Alternative considered: a dedicated `automation_runs` table duplicating turn status. Rejected because it would fork the UI and the run lifecycle.

### Schema migration v6 in `AgentRunStore`

`AgentRunStore` already owns the single SQLite connection and the `user_version` writer. Migration v6 adds `automation_tasks` with a foreign key to `chat_threads` and indexes on `enabled`/`next_run_at` and `thread_id`. No existing table changes, so downgrade only requires ignoring the table.

Alternative considered: `automations.json`. Rejected because task status must join turns in the same transaction and the file would need its own concurrency and migration handling.

### Execution lives in the desktop main process

`CopilotManager`, `AgentRunManager`, and the Pi host are desktop-side, while the archive worker is app-backend-side. The automation scheduler therefore lives in `packages/desktop/src/automation/` and subscribes to `BackendManager.onEvent` for `file:captured`. Archive stays where it is.

Alternative considered: running the scheduler in the app backend and asking the desktop to execute. Rejected because it would require a new cross-process execution protocol for no benefit.

### Thread-scoped sending without switching the active thread

`CopilotManager` gains `sendMessageToThread(threadId, content, metadata)`. It appends the user message and turn to the given thread and starts a run when the agent is idle. It never mutates `ChatStore.activeThreadId` and does not use the interactive message queue. The scheduler owns pending work instead.

Alternative considered: reuse `sendMessage` after switching threads. Rejected because it would move the user's chat view and mix unattended messages into the interactive queue.

### Per-task provider/model resolved from run metadata

Automation runs start with `metadata: { origin: 'automation', taskId, trigger }`. `resolveRunConfig` looks up the task and builds the run config from the task's provider/model, the global personality, workspace context, and skills. If the provider or model has been removed since the task was saved, the run fails with a visible assistant message instead of silently falling back.

Alternative considered: snapshotting provider/model into run metadata. Deferred; the task row is the authoritative selection and edits should take effect on the next run.

### Schedule model: interval or daily time, persisted `nextRunAt`

Triggers are stored as JSON (`{ kind: 'interval', minutes }` or `{ kind: 'daily', time: 'HH:mm' }`) in an array for future multi-trigger support. The scheduler ticks every 30 seconds, selects enabled tasks whose `next_run_at` is due, and persists the next occurrence after each run. On startup, an overdue task runs at most once (catch-up) before rescheduling. Manual runs do not move `next_run_at`.

Alternative considered: cron expressions. Deferred; interval/daily covers the first phase without a parser dependency.

### `file:captured` ingestion with debounce and batching

The scheduler subscribes to backend events in the desktop main process. For each enabled task with the event trigger, events enter a per-task pending batch. A 10-second debounce flushes the batch into one run; hashes are deduplicated and the batch is capped at 50 files. Trigger context is appended to the task prompt as a structured block:

```
[Trigger: file:captured]
captured: 12, included: 12
- hash=… mime=image/jpeg size=… domain=… capturedAt=…
```

Only domain, hash, MIME type, size, and capture time are included; page URLs, titles, and file paths are omitted. Disabled tasks ignore events.

Alternative considered: one run per captured file. Rejected: a bulk capture would produce dozens of redundant expensive runs.

### Busy policy: pending batch with TTL, single flight

When a trigger fires and any agent run is blocking, the batch stays pending and the scheduler retries on later ticks. Pending batches expire after 30 minutes and are recorded as skipped. A task with a running turn never starts a second run; new events merge into its pending batch. This protects interactive chat from long unattended tasks without silently dropping captures.

Alternative considered: FIFO queueing into the agent. Rejected because a 10-minute digest task would block the user's next message.

### Unattended tool policy

Automation runs receive `DEFAULT_PI_TOOLS` plus workspace tools (`list_dir`, `read_file`), the same system prompt composition as Copilot, and a fixed `auto` permission mode. Browser, tab, and media-write tool manifests are not exposed. `toolApproval` returns deny for `origin === 'automation'`, so a misconfigured tool cannot hang the run.

Alternative considered: full Copilot toolset with approval escalation. Rejected for the first phase: unattended runs cannot answer approvals, and browser control would surprise the user.

### UI: a dedicated 自动任务 section

A new `automations` section id is added to the rail between 任务 and 设置. The page lists task cards (name, prompt summary, model, trigger summary, enabled switch, last run status, run now, open conversation, edit, delete). Create/edit is a modal with name, prompt, provider/model (from `copilotListModels`), and trigger editor. The page uses the existing 6px section inset and headerless conventions.

Alternative considered: adding automation cards to the existing 任务 page. Rejected because that page is the deterministic media pipeline; mixing probabilistic AI tasks would blur the boundary this change is meant to establish.

### IPC surface

`contract.ts` gains automation task types and result shapes; `preload.ts` exposes `automationsList/Create/Update/Delete/Run` plus an `onAutomations` subscription. The main process broadcasts the task list (with derived last-turn status) after any CRUD, trigger, or run lifecycle change.

## Risks / Trade-offs

- **Long automation runs still block interactive chat while active** → The busy policy only prevents starting a task while chat is busy; once started, the task holds the single run. Mitigation: workspace-only tools keep runs short in phase 0/1; the header/status line makes the active run visible.
- **Clock changes and sleep can skip or double-fire a daily schedule** → `nextRunAt` is recomputed from the current local time after each run and on edit; catch-up runs at most once on startup, so duplicates are bounded.
- **Event storms from bulk capture** → Debounce window, hash dedupe, 50-file cap, and single-flight per task bound the work.
- **Task threads pollute chat history** → Accepted for now; threads are titled after the task. A later change can tag threads with an origin badge or hide them from the drawer.
- **Provider removed after a task is saved** → The run fails with a visible assistant message; the task is not silently rewritten.
- **Deleted task leaves an orphan thread** → Intentional: history remains readable. A later retention change can garbage-collect unused threads.
- **Privacy** → Trigger context excludes URLs, titles, and paths; prompts and outputs follow the existing cloud-consent rules of the selected provider.
- **Schema migration** → Additive v6 migration; if it fails, the feature is unavailable but chat and archive continue to run on the existing schema.

## Migration Plan

1. Add migration v6; existing databases gain the empty table on next launch.
2. Ship the module disabled by default: no tasks exist, so no timers or event subscriptions start.
3. Create the section and IPC; existing rail state falls back to 首页 if the saved section id is unknown.
4. Rollback: stop using the section; the table is ignored by older builds and no existing data is modified.

## Open Questions

- Should a later phase expose read-only media search to automation tasks so media digests can use library metadata instead of trigger payloads?
- When archive migrates into this module, does it become a built-in `system` task type or a deterministic tool used by AI tasks?
- Should task threads be excluded from the chat history drawer by default once task volume grows?
- Should manual runs clear an existing pending event batch, or leave it for the next trigger?
