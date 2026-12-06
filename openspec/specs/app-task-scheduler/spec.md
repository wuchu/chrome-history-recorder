# Spec: App Task Scheduler

## Purpose

Retain legacy classify/rename task records for diagnostics after the AI task scheduler was retired. These task types are no longer enqueued, claimed, or retried; new media processing runs through desktop automation tasks and process_media.

## Requirements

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
