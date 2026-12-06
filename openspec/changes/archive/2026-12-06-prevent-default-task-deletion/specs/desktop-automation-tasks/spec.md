## MODIFIED Requirements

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