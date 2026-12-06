## MODIFIED Requirements

### Requirement: AI rename task

The system SHALL provide a rename operation, invoked by `process_media`, that generates a display filename from media content using the provider and model of the invoking automation task, restricted to local providers.

#### Scenario: Generate display filename
- **WHEN** `process_media` requests a rename for a media hash
- **THEN** it SHALL obtain a representative image and call the task-selected local vision model with the configured naming style
- **AND** it SHALL sanitize the result and store it as the media's display filename

#### Scenario: Rename is display-only
- **WHEN** a rename operation completes
- **THEN** the system SHALL update only the media metadata display filename
- **AND** it SHALL NOT rename the content-addressed blob file on disk

#### Scenario: Missing media
- **WHEN** a rename operation references a hash whose content is unavailable
- **THEN** the operation SHALL return a skipped or failed outcome with an actionable reason
- **AND** the batch SHALL continue
