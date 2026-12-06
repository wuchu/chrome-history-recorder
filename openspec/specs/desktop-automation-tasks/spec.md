# desktop-automation-tasks Specification

## Purpose

Provide an independent desktop 自动任务 module where an automation task is a persistent AI
conversation bound to its own trigger. Each task stores a name, a natural-language prompt, a
provider and model, one or more triggers, an enabled flag, and a fixed workspace read-only tool
policy. Schedule triggers (interval or daily) and the `file:captured` event trigger start
unattended runs whose messages and turns land in the task's bound thread, so existing chat
history, tool timeline, and streaming UI are reused while the user's active thread is left
untouched. The module ships its own typed IPC surface and a 自动任务 section in the desktop rail,
and does not change the deterministic media-archive pipeline.
## Requirements
### Requirement: Default media automation tasks

The application SHALL seed two standard automation tasks, 自动打标签 and 自动重命名, the first time a usable AI provider and model are available. Both tasks SHALL be bound to the `file:captured` event trigger, enabled by default, and created through the normal automation task store so they have bound chat threads, run history, and the same edit, disable, rename, and run actions as user-created tasks. Neither default task SHALL be deletable.

Each default task SHALL carry a persistent seed identity that survives renaming. Seeding SHALL be recorded in a persistent marker with a seed version. When the marker is below the current seed version, the application SHALL reconcile the defaults: a missing default SHALL be recreated with a bound chat thread, its default name and prompt, a `file:captured` trigger, and an enabled state; an existing default SHALL be left untouched, preserving user edits to its name, prompt, provider, model, triggers, and enabled state. Reconciliation SHALL advance the marker only after both defaults exist. If no provider or model is available, seeding and reconciliation SHALL be deferred until one becomes available.

The tag task prompt SHALL direct the run to call `process_media` with `actions: ["classify"]` for every hash in the trigger context. The rename task prompt SHALL do the same with `actions: ["rename"]`. Neither task SHALL process historical backlog at seed time.

#### Scenario: Seed on first run with a provider

- **WHEN** the app starts with no seeding marker and a usable provider/model
- **THEN** 自动打标签 and 自动重命名 SHALL be created, enabled, and triggered by `file:captured`
- **AND** each SHALL have a bound chat thread titled with the task name
- **AND** the seeding marker SHALL be recorded

#### Scenario: Deferred seeding

- **WHEN** no usable provider or model exists
- **THEN** no default tasks SHALL be created and the marker SHALL stay unset
- **AND** seeding SHALL be retried when a provider becomes available or the automation list is requested

#### Scenario: Protected defaults cannot be deleted

- **WHEN** a deletion request targets a seeded default task
- **THEN** the request SHALL be rejected
- **AND** the task SHALL remain persisted, scheduled, and triggered
- **AND** its bound thread SHALL remain

#### Scenario: Missing default restored on upgrade

- **WHEN** the seeding marker is below the current seed version and one seeded default is missing
- **THEN** the missing default SHALL be recreated with its default name, prompt, provider/model, `file:captured` trigger, and enabled state
- **AND** an existing seeded default SHALL be left untouched, including any rename, edit, or disabled state
- **AND** the seeding marker SHALL advance to the current seed version

#### Scenario: No historical backlog

- **WHEN** the default tasks are seeded or a missing default is restored
- **THEN** only future `file:captured` events SHALL trigger them
- **AND** existing unprocessed media SHALL NOT be enqueued

### Requirement: Automation task definitions

The desktop application SHALL persist automation tasks in the desktop database. Each task SHALL have a stable identifier, a name, a natural-language prompt, a provider identifier, a model identifier, at least one trigger, an enabled flag, a tool policy, creation and update timestamps, and exactly one bound chat thread. The application SHALL reject a task whose provider or model is not present in the configured provider settings.

#### Scenario: Create a task

- **WHEN** the user creates a task with a name, prompt, provider, model, and trigger
- **THEN** the task SHALL be persisted with a new stable identifier and enabled by default
- **AND** a chat thread SHALL be created for the task and bound to it
- **AND** the bound thread title SHALL match the task name

#### Scenario: Reject an unknown model

- **WHEN** the user saves a task whose model is not configured for the selected provider
- **THEN** the save SHALL fail with a validation error
- **AND** no task or thread SHALL be created

#### Scenario: Rename a task

- **WHEN** the user renames a task
- **THEN** the task's bound thread title SHALL update to the new name
- **AND** its conversation history SHALL be preserved

### Requirement: Task-bound conversations

Each automation run SHALL append a user message and a chat turn to the task's bound thread. Starting an automation run SHALL NOT change the user's active chat thread. Deleting an unprotected task SHALL remove its definition and scheduling but SHALL keep the bound thread and its history. A thread bound to a seeded default task SHALL NOT be removed by conversation management, and it SHALL keep the task alive.

#### Scenario: Run while another conversation is active

- **WHEN** a task runs while the user has a different chat thread active
- **THEN** the task's user message and turn SHALL be appended to the task thread
- **AND** the user's active thread SHALL remain unchanged
- **AND** the active thread's messages SHALL NOT receive the task output

#### Scenario: Delete a task

- **WHEN** the user deletes an unprotected task
- **THEN** the task SHALL no longer be scheduled or triggered
- **AND** its thread and prior turns SHALL remain available in chat history

#### Scenario: Protected thread survives a new conversation

- **WHEN** the user starts a new conversation while the active thread is empty and bound to a seeded default task
- **THEN** the bound thread SHALL remain persisted
- **AND** the seeded default task SHALL remain
- **AND** the new conversation SHALL become the active thread

### Requirement: Schedule triggers

Automation tasks SHALL support two schedule trigger kinds: a repeat interval of 1 to 1440 minutes, and a daily time in `HH:mm` local time. The application SHALL persist the next scheduled run time for each enabled scheduled task. Editing a schedule SHALL recompute the next run time. A disabled task SHALL have no scheduled run.

#### Scenario: Interval trigger fires

- **WHEN** an enabled task with an interval trigger reaches its next scheduled run time
- **THEN** the task SHALL start a run
- **AND** the next run time SHALL advance by the configured interval

#### Scenario: Daily trigger fires

- **WHEN** an enabled task with a daily trigger reaches its configured local time
- **THEN** the task SHALL start a run
- **AND** the next run time SHALL advance by one local day

#### Scenario: Restart catch-up

- **WHEN** the application starts and an enabled scheduled task's next run time is in the past
- **THEN** the task SHALL run at most once during startup
- **AND** the next run time SHALL then advance to the next future occurrence

#### Scenario: Manual run does not move the schedule

- **WHEN** the user runs a scheduled task manually
- **THEN** the run SHALL start
- **AND** the next scheduled run time SHALL NOT change

### Requirement: Captured-media event trigger

Automation tasks SHALL support exactly one event trigger in this change: `file:captured`, emitted when a captured media file is stored. Captured events SHALL be coalesced per task within a debounce window into a single run, deduplicated by content hash, and capped at 50 files per batch. The run message SHALL include a structured trigger context with the event name, batch count, and each file's content hash, MIME type, size, source domain, and capture time. Trigger context SHALL NOT include page URLs, page titles, or local file paths.

#### Scenario: Multiple captures coalesce

- **WHEN** several `file:captured` events arrive for the same task within the debounce window
- **THEN** the task SHALL start one run containing all captured files in one trigger context
- **AND** duplicate hashes SHALL appear only once

#### Scenario: Disabled task ignores captures

- **WHEN** `file:captured` arrives while the task is disabled
- **THEN** no run SHALL start
- **AND** no trigger context SHALL be retained for that event

#### Scenario: Batch size limit

- **WHEN** more than 50 unique files are captured within one debounce window
- **THEN** the trigger context SHALL include at most 50 files
- **AND** it SHALL state the total count and the number included

### Requirement: Automation execution policy

An automation run SHALL start only when no blocking agent run exists. When a trigger fires while an agent run is blocking, the application SHALL retain a pending batch for that task and retry it on a later scheduler tick; a pending batch older than 30 minutes SHALL expire and be recorded as skipped. A task SHALL run at most once at a time. Unattended runs SHALL use the `auto` permission mode with the workspace read-only tool set and the `process_media` media tool. Automation runs SHALL NOT expose generic media mutation tools such as `tag_media` or `rename_media`, browser tools, or workspace write tools. Tool calls admitted by the automation tool policy SHALL be auto-approved without waiting for the user; tools outside the policy SHALL be rejected by the guard.

#### Scenario: Busy agent defers the trigger

- **WHEN** a trigger fires while another agent run is blocking
- **THEN** the task SHALL NOT start immediately
- **AND** its pending batch SHALL be retried on a later tick when the agent becomes idle

#### Scenario: Single flight per task

- **WHEN** a trigger fires for a task that already has a running turn
- **THEN** no second run SHALL start for that task
- **AND** the new trigger SHALL be merged into the pending batch where applicable

#### Scenario: Stale pending batch expires

- **WHEN** a pending batch has waited more than 30 minutes without starting
- **THEN** the batch SHALL be dropped
- **AND** the task's last run status SHALL record that the trigger was skipped

#### Scenario: Unattended tool policy

- **WHEN** an automation run requests a tool outside the read-only workspace set and `process_media`
- **THEN** the guard SHALL reject the request
- **AND** the run SHALL NOT wait for user approval

#### Scenario: Admitted tools are auto-approved

- **WHEN** an automation run requests `process_media` or another tool in its permitted set
- **THEN** the approval step SHALL allow it automatically
- **AND** no approval prompt SHALL be raised

#### Scenario: Media processing tool available

- **WHEN** an automation run processes captured hashes
- **THEN** it SHALL be able to call `process_media`
- **AND** it SHALL NOT be able to call generic media mutation tools directly

### Requirement: Automation task surface

The desktop rail SHALL include a 自动任务 destination. Its page SHALL list automation tasks with name, prompt summary, provider and model, trigger summary, enabled switch, last run time and status, and actions to run now, open conversation, edit, and delete. Seeded default tasks SHALL appear as ordinary rows with the same controls except delete: the page SHALL identify them as defaults and SHALL NOT offer a delete action for them. The page SHALL provide a create flow. When no task exists, it SHALL show an empty state that explains how to create the first task; when defaults were seeded, they SHALL be listed instead of the empty state. Opening a task's conversation SHALL switch the chat to that task's thread.

#### Scenario: List tasks

- **WHEN** the user opens 自动任务
- **THEN** every persisted task, including seeded defaults, SHALL be listed with its trigger summary and last run status
- **AND** disabled tasks SHALL be visually distinguishable

#### Scenario: Protected row actions

- **WHEN** the 自动任务 page renders a seeded default task
- **THEN** the row SHALL show a default marker
- **AND** it SHALL NOT offer a delete action
- **AND** run now, open conversation, edit, rename, and disable SHALL remain available

#### Scenario: Run now

- **WHEN** the user activates run now on an enabled task
- **THEN** a turn SHALL be created in the task thread
- **AND** the task's last run status SHALL update without a manual refresh

#### Scenario: Open conversation

- **WHEN** the user opens a task's conversation
- **THEN** the chat SHALL switch to the task's thread
- **AND** the chat panel SHALL be shown

#### Scenario: Empty state

- **WHEN** no automation task exists because seeding has not run
- **THEN** the page SHALL show an empty state that explains how to create the first task

### Requirement: Automation IPC surface

The renderer SHALL access automation tasks through a typed preload bridge supporting list, create, update, delete, and run. The main process SHALL broadcast automation state changes so the 自动任务 page and chat history update without polling. A delete request for a seeded default task SHALL be rejected with a protected error and SHALL leave the task unchanged. Renderer-supplied seed identity SHALL be ignored on create.

#### Scenario: Create through the bridge

- **WHEN** the renderer creates a task through the preload bridge
- **THEN** the main process SHALL persist the task
- **AND** it SHALL broadcast the updated automation list

#### Scenario: Delete a protected task through the bridge

- **WHEN** the renderer requests deletion of a seeded default task
- **THEN** the bridge SHALL return a protected error
- **AND** the task list SHALL remain unchanged

#### Scenario: Run result is reported

- **WHEN** the renderer requests a manual run
- **THEN** the result SHALL report success or a specific reason such as already running, disabled, or provider unavailable

### Requirement: Media model capability warning

The 自动任务 task editor SHALL warn when the selected provider model does not appear to accept image input, using a normalized model-name heuristic. The warning SHALL be advisory and SHALL NOT block saving or running the task. When an image action fails for a model that appears text-only, the run result SHALL include an actionable reason.

#### Scenario: Warn for a text-only model

- **WHEN** the user selects or edits a task whose model name lacks any vision marker
- **THEN** the editor SHALL show an advisory warning that tagging and renaming may fail
- **AND** the user SHALL still be able to save and run the task

#### Scenario: Normalize separators before matching

- **WHEN** a model name uses separators such as `Gemma-4` or `qwen2.5-vl`
- **THEN** the warning heuristic SHALL normalize the name and its markers before matching
- **AND** a model that matches after normalization SHALL NOT be flagged

#### Scenario: Actionable run failure

- **WHEN** `process_media` fails to classify or rename with a model that appears text-only
- **THEN** the tool result SHALL include a reason that points to choosing an image-capable model
- **AND** the task SHALL remain enabled for later runs

