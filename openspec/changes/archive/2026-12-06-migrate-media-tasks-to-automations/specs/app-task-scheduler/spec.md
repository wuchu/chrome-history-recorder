## ADDED Requirements

### Requirement: Legacy AI task records are retained

The app SHALL retain existing `classify` and `rename` task rows in VFS storage for diagnostics after the scheduler is retired. It SHALL NOT enqueue, claim, requeue, or retry these task types. On startup, pending and processing rows SHALL be marked `skipped` with a migration reason.

#### Scenario: Existing rows remain readable

- **WHEN** the app starts after the upgrade
- **THEN** completed, failed, and skipped classify/rename rows SHALL remain queryable
- **AND** no scheduler SHALL claim them

#### Scenario: New captures do not enqueue legacy work

- **WHEN** a file is captured
- **THEN** the app SHALL NOT create classify or rename task rows
- **AND** the seeded automation tasks SHALL process the capture instead

#### Scenario: Unfinished work is migrated

- **WHEN** pending or processing classify/rename rows exist at startup
- **THEN** they SHALL be marked `skipped` with the migration reason
- **AND** archive tasks SHALL be unaffected

## REMOVED Requirements

### Requirement: Scheduler runs in the app process

**Reason**: The dedicated classify/rename scheduler is replaced by standard automation tasks and the `process_media` operation.

**Migration**: See `media-ai-processing` and `desktop-automation-tasks`; media archive keeps its own runner.

### Requirement: Claim and dispatch typed tasks

**Reason**: There is no longer a classify/rename claim loop; automation runs invoke `process_media` instead.

**Migration**: Existing work is migrated to `skipped`; new captures trigger the seeded automation tasks.

### Requirement: Per-task-type concurrency limits

**Reason**: Concurrency limits belonged to the removed scheduler; `process_media` processes a bounded batch inside one automation run.

**Migration**: No user-facing equivalent; remove the per-type concurrency controls.

### Requirement: Retry with backoff

**Reason**: The scheduler retry loop is removed; `process_media` reports transient failures to the automation run for a later trigger.

**Migration**: Retry happens through a future automation trigger, not a per-task retry policy.

### Requirement: Stale task recovery

**Reason**: The scheduler no longer claims tasks, so stale `processing` recovery is unnecessary.

**Migration**: On upgrade, pending and processing classify/rename rows are marked `skipped`.

### Requirement: Paused and running intent

**Reason**: The per-task-type pause intent is removed with the scheduler.

**Migration**: Use the enabled switch on the seeded automation tasks.

### Requirement: Auto-enqueue on ingest

**Reason**: Ingest no longer creates classify/rename tasks; the `file:captured` automation trigger replaces it.

**Migration**: The seeded default tasks process captured hashes through `process_media`.

### Requirement: Eligibility-aware maintenance actions

**Reason**: Retry-failed, requeue, and full-rescan actions for the AI queue are removed.

**Migration**: `process_media` evaluates eligibility on every call and reports skipped outcomes.

### Requirement: Startup reconciliation of ineligible tasks

**Reason**: The queue is no longer claimed or reconciled.

**Migration**: Pending work is marked `skipped` during the upgrade migration.

### Requirement: Trashed media is not processed

**Reason**: Queue-level trash handling belonged to the scheduler.

**Migration**: `process_media` skips trashed hashes per call.
