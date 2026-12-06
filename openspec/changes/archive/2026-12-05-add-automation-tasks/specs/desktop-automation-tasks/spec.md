## ADDED Requirements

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

Each automation run SHALL append a user message and a chat turn to the task's bound thread. Starting an automation run SHALL NOT change the user's active chat thread. Deleting a task SHALL remove its definition and scheduling but SHALL keep the bound thread and its history.

#### Scenario: Run while another conversation is active

- **WHEN** a task runs while the user has a different chat thread active
- **THEN** the task's user message and turn SHALL be appended to the task thread
- **AND** the user's active thread SHALL remain unchanged
- **AND** the active thread's messages SHALL NOT receive the task output

#### Scenario: Delete a task

- **WHEN** the user deletes a task
- **THEN** the task SHALL no longer be scheduled or triggered
- **AND** its thread and prior turns SHALL remain available in chat history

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

An automation run SHALL start only when no blocking agent run exists. When a trigger fires while an agent run is blocking, the application SHALL retain a pending batch for that task and retry it on a later scheduler tick; a pending batch older than 30 minutes SHALL expire and be recorded as skipped. A task SHALL run at most once at a time. Unattended runs SHALL use the `auto` permission mode with the workspace read-only tool set and SHALL NOT expose browser, tab, or media-write tools; any tool request that would require approval SHALL be denied instead of waiting for the user.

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

- **WHEN** an automation run requests a tool outside the workspace read-only set
- **THEN** the request SHALL be denied
- **AND** the run SHALL NOT wait for user approval

### Requirement: Automation task surface

The desktop rail SHALL include a 自动任务 destination. Its page SHALL list automation tasks with name, prompt summary, provider and model, trigger summary, enabled switch, last run time and status, and actions to run now, open conversation, edit, and delete. The page SHALL provide a create flow and a valid empty state. Opening a task's conversation SHALL switch the chat to that task's thread.

#### Scenario: List tasks

- **WHEN** the user opens 自动任务
- **THEN** every persisted task SHALL be listed with its trigger summary and last run status
- **AND** disabled tasks SHALL be visually distinguishable

#### Scenario: Run now

- **WHEN** the user activates run now on an enabled task
- **THEN** a turn SHALL be created in the task thread
- **AND** the task's last run status SHALL update without a manual refresh

#### Scenario: Open conversation

- **WHEN** the user opens a task's conversation
- **THEN** the chat SHALL switch to the task's thread
- **AND** the chat panel SHALL be shown

#### Scenario: Empty state

- **WHEN** no automation task exists
- **THEN** the page SHALL show an empty state that explains how to create the first task

### Requirement: Automation IPC surface

The renderer SHALL access automation tasks through a typed preload bridge supporting list, create, update, delete, and run. The main process SHALL broadcast automation state changes so the 自动任务 page and chat history update without polling.

#### Scenario: Create through the bridge

- **WHEN** the renderer creates a task through the preload bridge
- **THEN** the main process SHALL persist the task
- **AND** it SHALL broadcast the updated automation list

#### Scenario: Run result is reported

- **WHEN** the renderer requests a manual run
- **THEN** the result SHALL report success or a specific reason such as already running, disabled, or provider unavailable
