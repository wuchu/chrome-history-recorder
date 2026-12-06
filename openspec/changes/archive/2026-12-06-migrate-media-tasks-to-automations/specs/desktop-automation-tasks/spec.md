## ADDED Requirements

### Requirement: Default media automation tasks

The application SHALL seed two standard automation tasks, 自动打标签 and 自动重命名, the first time a usable AI provider and model are available. Both tasks SHALL be bound to the `file:captured` event trigger, enabled by default, and created through the normal automation task store so they have bound chat threads, run history, and the same edit, disable, run, and delete actions as user-created tasks.

Seeding SHALL be recorded in a persistent marker. The application SHALL NOT recreate the tasks after the user deletes or disables them. If no provider or model is available, seeding SHALL be deferred until one becomes available.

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

#### Scenario: User deletion is respected

- **WHEN** the seeding marker is set and the user deletes a default task
- **THEN** the task SHALL NOT be recreated

#### Scenario: No historical backlog

- **WHEN** the default tasks are seeded
- **THEN** only future `file:captured` events SHALL trigger them
- **AND** existing unprocessed media SHALL NOT be enqueued

## MODIFIED Requirements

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

The desktop rail SHALL include a 自动任务 destination. Its page SHALL list automation tasks with name, prompt summary, provider and model, trigger summary, enabled switch, last run time and status, and actions to run now, open conversation, edit, and delete. Seeded default tasks SHALL appear as ordinary rows with the same controls. The page SHALL provide a create flow. When no task exists, it SHALL show an empty state that explains how to create the first task; when defaults were seeded, they SHALL be listed instead of the empty state. Opening a task's conversation SHALL switch the chat to that task's thread.

#### Scenario: List tasks

- **WHEN** the user opens 自动任务
- **THEN** every persisted task, including seeded defaults, SHALL be listed with its trigger summary and last run status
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

- **WHEN** no automation task exists because seeding has not run
- **THEN** the page SHALL show an empty state that explains how to create the first task
