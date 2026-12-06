# Task Queue

## Purpose

Manage typed AI task queues (classification and rename) for media captured and stored in VFS, providing persistence, app-owned scheduling, and status reporting.
## Requirements
### Requirement: Multi-type task model
The system SHALL model AI work as typed tasks that share one queue, where each task has a `task_type` and a `target_hash`, and at most one task exists per `(task_type, target_hash)` pair.

#### Scenario: Enqueue typed tasks for one file
- **WHEN** a new media file is captured
- **THEN** the system SHALL be able to enqueue a `classify` task and a `rename` task for the same hash
- **AND** the two tasks SHALL have independent status, attempts, and errors

#### Scenario: Idempotent automatic enqueue
- **WHEN** an automatic enqueue targets a `(task_type, target_hash)` pair that already has a task
- **THEN** the system SHALL NOT create a duplicate task
- **AND** it SHALL NOT reset an existing completed task

#### Scenario: Unknown task type
- **WHEN** the engine claims a task whose `task_type` has no registered handler
- **THEN** the system SHALL mark the task failed with an actionable error message
- **AND** it SHALL continue processing other tasks

### Requirement: Queue persistence

The system SHALL persist typed task state in the VFS Service storage layer so task status can be resumed and reported after app or browser restart.

#### Scenario: Persist tasks through VFS
- **WHEN** a task is enqueued or changes status
- **THEN** the system SHALL persist the task state through VFS Service storage
- **AND** it SHALL NOT write standalone queue files outside the workspace

#### Scenario: Load tasks on startup
- **WHEN** the app starts
- **THEN** the system SHALL make the persisted typed task status available to the scheduler and UI

#### Scenario: Empty queue on first run
- **WHEN** no persisted task entries exist
- **THEN** the system SHALL report an empty queue

### Requirement: Queue operations
The system SHALL support typed task operations for media hashes captured and stored in VFS.
The engine SHALL claim tasks according to the pause state and concurrency limit of each task type.

#### Scenario: Add to queue
- **WHEN** a new media file is captured and saved to VFS
- **THEN** the system SHALL add its hash to the pending task queue for each configured task type

#### Scenario: Claim next task
- **WHEN** a task type is not paused and a slot for that task type is free
- **THEN** the system SHALL atomically claim a pending task of that type for processing
- **AND** a claimed task SHALL move from `pending` to `processing`

#### Scenario: Mark complete
- **WHEN** a task succeeds
- **THEN** the system SHALL mark the task completed and update the task-type-owned metadata

#### Scenario: Mark failed
- **WHEN** a task fails
- **THEN** the system SHALL increment its attempt count, record the error, and either schedule a retry or mark it failed according to `max_attempts`

### Requirement: Skipped task status

The system SHALL support `skipped` as a terminal task status meaning "this media is not applicable to the AI pipeline". A skipped task SHALL record a human-readable reason, SHALL NOT be claimable, SHALL NOT be retried automatically, and SHALL persist across restarts.

#### Scenario: Record a skipped task for new media
- **WHEN** an ineligible media hash is recorded for a task type that has no existing row
- **THEN** the system SHALL create the row with status `skipped` and the eligibility reason
- **AND** it SHALL NOT create the row as `pending`

#### Scenario: Convert an existing pending or failed task
- **WHEN** a pending or failed task is determined to reference ineligible media
- **THEN** the system SHALL set its status to `skipped` and record the reason
- **AND** it SHALL clear `next_run_at` and `started_at`
- **AND** it SHALL leave `attempts` unchanged because no retry occurred

#### Scenario: Preserve completed results
- **WHEN** a completed task exists for media that is currently ineligible
- **THEN** the system SHALL leave the completed task unchanged

#### Scenario: Skipped tasks are not claimable
- **WHEN** the engine claims pending tasks
- **THEN** tasks with status `skipped` SHALL NOT be returned
- **AND** they SHALL NOT consume a concurrency slot

#### Scenario: Skipped status survives restart
- **WHEN** the app restarts
- **THEN** skipped tasks SHALL remain skipped
- **AND** stale-task recovery SHALL NOT reset them to pending

### Requirement: Queue priority

The system SHALL support priority-based processing for VFS classification queue entries.

#### Scenario: Priority queue
- **WHEN** queue entries have different priorities
- **THEN** the app scheduler SHALL process higher priority entries before lower priority entries when possible

#### Scenario: Default priority
- **WHEN** no priority is specified for a captured media item
- **THEN** the system SHALL use the default classification priority

### Requirement: Queue status

The system SHALL provide queue status information that includes per-type counts and per-type scheduler state.

#### Scenario: Show queue status
- **WHEN** the UI requests queue status
- **THEN** the system SHALL return pending, processing, completed, failed, and skipped counts
- **AND** it SHALL include a per-task-type breakdown
- **AND** it SHALL include the running or paused state, processing count, and concurrency limit for each task type
- **AND** `total` SHALL include skipped rows

#### Scenario: Refresh queue after actions
- **WHEN** the user starts, pauses, retries, clears, refreshes, or requeues work
- **THEN** the UI SHALL refresh queue status from the app

### Requirement: Queue recovery
The system SHALL tolerate missing or unavailable queue storage without exposing standalone queue files.

#### Scenario: VFS unavailable
- **WHEN** the UI requests queue status while VFS is unavailable
- **THEN** the system SHALL show an actionable unavailable state instead of reading a local queue file

#### Scenario: VFS queue storage recovers
- **WHEN** the VFS connection is restored
- **THEN** the system SHALL resume reporting queue status from VFS storage and resume processing
