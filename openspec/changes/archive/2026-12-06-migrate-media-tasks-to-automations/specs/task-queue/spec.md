## REMOVED Requirements

### Requirement: Scheduler running state

**Reason**: The classify/rename scheduler and its running/paused state are removed.

**Migration**: Standard automation tasks replace the scheduler; their enabled switch controls future processing.

### Requirement: Default paused classification processing

**Reason**: There is no default classify processing state to configure.

**Migration**: Seeded default tasks are enabled and can be disabled individually.

### Requirement: Paused scheduler queueing semantics

**Reason**: No queue is consumed by the scheduler anymore.

**Migration**: Existing pending work is marked `skipped`; new work arrives through `file:captured` triggers.

### Requirement: User-triggered requeue

**Reason**: Requeueing classify/rename work is no longer supported.

**Migration**: Run the seeded automation task manually to process a new capture batch.

### Requirement: Full rescan refresh

**Reason**: Full AI queue rescans are removed with the queue engine.

**Migration**: None; historical media is not bulk re-enqueued.

### Requirement: Queue status events

**Reason**: Scheduler queue/scheduler status events are no longer emitted.

**Migration**: Automation list events and task run history replace them.

### Requirement: Trash-aware task claiming

**Reason**: There is no scheduler claim loop to skip trashed media.

**Migration**: `process_media` skips trashed hashes per call.

### Requirement: Per-task-type concurrency limits

**Reason**: Per-type concurrency settings are removed with the scheduler.

**Migration**: `process_media` processes a bounded batch within one automation run.
