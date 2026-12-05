# Dev Data Seeding

## Purpose

Define deterministic development fixtures, seeding through the normal ingest path, representative development library state, guarded development tooling commands, and offline seeding.

## Requirements

### Requirement: Generated development fixtures

The development profile SHALL be seeded from deterministic, generated fixtures rather than real user data. Fixtures SHALL include images in the formats the capture and eligibility pipelines support (JPEG, PNG, WebP, GIF, BMP) at multiple dimensions, plus the bundled video and audio fixtures.

Image fixtures SHALL be generated locally with fixed dimensions, colors, and text labels so that repeated generation yields identical bytes: JPEG, PNG, WebP, and GIF encoded with the bundled `sharp` dependency, and BMP encoded from `sharp` raw pixels by the seed script. Video fixtures SHALL reuse `packages/desktop/fixtures/*.mp4` and `*.m4a`.

#### Scenario: Deterministic generation

- **WHEN** `pnpm dev:seed` runs twice on the same machine and code version
- **THEN** every generated image SHALL have the same SHA-256 hash both times

#### Scenario: Format coverage

- **WHEN** the development library is seeded
- **THEN** it SHALL contain at least one image of each supported format
- **AND** it SHALL contain at least one video and one audio-only fixture

#### Scenario: No real data

- **WHEN** seeding runs
- **THEN** it SHALL NOT read the production workspace, production user data, or any media outside the repository fixtures

### Requirement: Seed through the normal ingest path

Seed media SHALL enter the development workspace through the same ingest path used by capture (`VFSAPI.saveFile` or `POST /upload`), so content hashing, deduplication, thumbnails, metadata rows, events, and the ingest hook behave exactly as in normal use.

#### Scenario: Ingest behavior

- **WHEN** a fixture is seeded
- **THEN** a blob, metadata row, and thumbnails SHALL be created through the production code path
- **AND** duplicate content SHALL be reported as a duplicate rather than creating another row

#### Scenario: Re-running seed

- **WHEN** `pnpm dev:seed` runs again without `--reset`
- **THEN** existing fixture hashes SHALL be detected as duplicates
- **AND** the workspace SHALL NOT accumulate duplicate rows or blobs

### Requirement: Representative library state

The seeded development library SHALL provide representative states for UI and pipeline debugging: source URLs and domains, AI names, confidence and model fields, tag vocabulary with usage counts and aliases, pinned tags, starred and noted items, a trashed item, completed and pending classify/rename tasks, and a configuration with classification paused.

#### Scenario: Library browsing

- **WHEN** the development UI opens the media library
- **THEN** it SHALL show multiple media types, source domains, tags, and starred and trashed states

#### Scenario: Task console

- **WHEN** the development task console opens
- **THEN** it SHALL show completed, pending, and failed or skipped task examples

#### Scenario: Search

- **WHEN** a developer searches seeded names, tags, or source domains
- **THEN** the search SHALL return seeded results

### Requirement: Development tooling commands

The system SHALL provide development commands with guarded behavior:

- `dev:setup` creates the development subtree, marker, launcher, and a default development configuration, and ensures the dedicated extension browser profile directory exists.
- `dev:seed` generates fixtures and ingests them into the development workspace; optional `--ai` enqueues classification, and `--reset` recreates the workspace first.
- `dev:doctor` prints the resolved profile, data home, workspace, launcher, ports, and any profile or migration inconsistencies, and exits non-zero on mismatch.
- `dev:reset` deletes only the development subtree, with realpath, directory-name, and marker assertions; it SHALL refuse to delete the data home root, the user home, the filesystem root, or any production path.

#### Scenario: Setup is idempotent

- **WHEN** `pnpm dev:setup` runs twice
- **THEN** the second run SHALL preserve existing development data
- **AND** it SHALL restore any missing directory or metadata file

#### Scenario: Reset guard

- **WHEN** `pnpm dev:reset` resolves a path that is not the development subtree
- **THEN** it SHALL abort without deleting anything

#### Scenario: Doctor detects mismatch

- **WHEN** the development launcher points at a workspace with a production marker
- **THEN** `pnpm dev:doctor` SHALL report the mismatch and exit non-zero

### Requirement: Seed works without external services

Seeding and the development setup SHALL NOT require Ollama, the production backend, or network access. Real classification SHALL be optional.

#### Scenario: Ollama unavailable

- **WHEN** Ollama is not running
- **THEN** `pnpm dev:seed` SHALL still produce a complete seeded library
- **AND** classification-related seeded states SHALL be written directly

#### Scenario: Optional AI run

- **WHEN** `pnpm dev:seed --ai` runs with Ollama available
- **THEN** the seeded media SHALL be enqueued for real classification
- **AND** the default seed without `--ai` SHALL remain offline-only
