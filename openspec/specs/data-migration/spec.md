# Data Migration

## Purpose

Define the explicit migration of pre-existing data into the production profile, including verification, non-destructive rollback, idempotent reruns, and the rule that legacy data is never copied into development.

## Requirements

### Requirement: Explicit migration command

The system SHALL provide an explicit migration command that moves all pre-existing data into the production profile. The command SHALL support `--dry-run`, which prints the full plan and verification strategy without modifying any file.

The command SHALL refuse to run while any application instance or backend holds the source or destination workspace, and SHALL explain how to stop it.

#### Scenario: Dry run

- **WHEN** the operator runs `pnpm data:migrate --dry-run`
- **THEN** the command SHALL print the detected legacy paths, planned destinations, volume comparison, and verification steps
- **AND** it SHALL NOT create, move, or delete any file

#### Scenario: Application running

- **WHEN** the command detects an active lock, a listening backend port, or SQLite `-wal`/`-shm` activity on the source workspace
- **THEN** it SHALL abort with a non-zero status
- **AND** it SHALL print which process or lock blocked the migration

### Requirement: All existing data becomes production

The migration SHALL treat every pre-existing data location as production data and relocate it into the production subtree:

- `~/.vfs-workspace` → `<data-home>/production/workspace`
- `<legacy launcher configuration>` → `<data-home>/production/launcher.json`
- `~/Library/Application Support/desktop` → `<data-home>/production/user-data`

The legacy launcher configuration SHALL be read from the platform location used before this change (`~/Library/Application Support/browser-media-recorder/config.json` on macOS, the XDG config directory on Linux, `%APPDATA%` on Windows). The migrated workspace SHALL receive a `production` marker, and the production subtree SHALL receive `profile.json` and `layout.json` as needed.

#### Scenario: Workspace migration

- **WHEN** `~/.vfs-workspace` exists and the production workspace does not
- **THEN** its contents SHALL become `<data-home>/production/workspace`
- **AND** the workspace SHALL carry a `production` marker afterwards

#### Scenario: Legacy user data migration

- **WHEN** the legacy Electron user data directory exists
- **THEN** its omnibox history, agent databases, chat data, preferences, and sessions SHALL become `<data-home>/production/user-data`
- **AND** the legacy directory SHALL NOT be deleted

#### Scenario: Missing source

- **WHEN** a legacy source does not exist
- **THEN** the migration SHALL record it as skipped in the report
- **AND** it SHALL continue with the remaining sources

#### Scenario: Custom legacy workspace path

- **WHEN** the legacy launcher configuration points at a workspace other than `~/.vfs-workspace`
- **THEN** that workspace SHALL be migrated instead
- **AND** the production `launcher.json` SHALL keep pointing at the migrated location

### Requirement: Verification before switching

The migration SHALL verify the destination before making it the active production location. Verification SHALL include a file-count comparison, a total-byte comparison, a sampled SHA-256 comparison for blobs, and a SQLite `PRAGMA integrity_check` (plus `PRAGMA quick_check`) when a database is present.

#### Scenario: Same-volume move

- **WHEN** source and destination are on the same volume
- **THEN** the migration SHALL use a rename
- **AND** it SHALL still run the integrity and count checks before writing the new launcher configuration and marker

#### Scenario: Cross-volume copy

- **WHEN** source and destination are on different volumes
- **THEN** the migration SHALL copy, verify counts, bytes, sampled hashes, and database integrity
- **AND** it SHALL write the new launcher configuration only after verification succeeds

#### Scenario: Verification failure

- **WHEN** any verification check fails
- **THEN** the migration SHALL stop
- **AND** the previous launcher configuration and workspace SHALL remain effective
- **AND** no partial destination SHALL be reported as active

### Requirement: Non-destructive rollback

The migration SHALL NOT delete source data automatically. The previous launcher configuration SHALL be preserved as a `.legacy` file, and the command SHALL print rollback instructions that restore the previous locations.

#### Scenario: Successful migration keeps sources

- **WHEN** the migration completes successfully
- **THEN** the legacy launcher configuration SHALL be preserved with a `.legacy` suffix
- **AND** the report SHALL list every retained source path

#### Scenario: Rollback instructions

- **WHEN** the migration reports success
- **THEN** it SHALL print how to restore the previous launcher configuration and workspace location

### Requirement: Idempotent and resumable migration

Re-running the migration SHALL be safe. A completed migration SHALL be detected and reported without moving data again. A partially completed destination SHALL be resumable only with an explicit `--resume` flag, and the command SHALL never overwrite a non-empty destination silently.

#### Scenario: Second run after success

- **WHEN** the migration runs again after a completed migration
- **THEN** it SHALL report that the production profile is already migrated
- **AND** it SHALL NOT modify any file

#### Scenario: Non-empty destination

- **WHEN** the destination workspace exists and is non-empty and `--resume` is not passed
- **THEN** the migration SHALL abort with an explanation

#### Scenario: Resume

- **WHEN** `--resume` is passed and the destination matches a previous partial migration
- **THEN** the migration SHALL continue from the verified state without duplicating files

### Requirement: Development data is not migrated

The migration SHALL NOT copy legacy data into the development subtree. The development profile SHALL start from generated seed data.

#### Scenario: Development stays empty

- **WHEN** the migration completes
- **THEN** `<data-home>/development/workspace` SHALL contain only data created by development setup or seeding
- **AND** no legacy real media, history, or chat data SHALL be present there
