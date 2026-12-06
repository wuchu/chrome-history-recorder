## MODIFIED Requirements

### Requirement: AI rename task

The system SHALL provide a rename operation, invoked by `process_media`, that generates a display filename from media content using the Ollama vision model.

#### Scenario: Generate display filename
- **WHEN** `process_media` requests a rename for a media hash
- **THEN** it SHALL obtain a representative image and call the Ollama vision model with the configured naming style
- **AND** it SHALL sanitize the result and store it as the media's display filename

#### Scenario: Rename is display-only
- **WHEN** a rename operation completes
- **THEN** the system SHALL update only the media metadata display filename
- **AND** it SHALL NOT rename the content-addressed blob file on disk

#### Scenario: Missing media
- **WHEN** a rename operation references a hash whose content is unavailable
- **THEN** the operation SHALL return a skipped or failed outcome with an actionable reason
- **AND** the batch SHALL continue

### Requirement: Rename naming style
The system SHALL build the rename prompt from the configured rename template and apply the result to generated display filenames.

#### Scenario: Style baked into template
- **WHEN** a rename operation generates a filename
- **THEN** the prompt SHALL be built from the configured rename template, whose naming style is written directly into the template text
- **AND** the resulting filename SHALL be sanitized for display

#### Scenario: Use user template when set
- **WHEN** a user-supplied rename template is configured
- **THEN** the system SHALL build the prompt from that template

#### Scenario: Fall back to default template
- **WHEN** no rename template is configured
- **THEN** the system SHALL build the prompt from the built-in default template

#### Scenario: Empty or invalid model output
- **WHEN** the model returns an empty or unusable filename
- **THEN** the system SHALL keep the existing display filename or fall back to the media hash
- **AND** it SHALL report the failure in the batch result

### Requirement: Unprocessable media is skipped, not retried

The rename operation SHALL share the AI media eligibility decision with classification. Ineligible media and permanent unprocessable-media failures SHALL produce a skipped outcome without a vision call.

#### Scenario: Ineligible media is never sent to the model
- **WHEN** a rename operation is requested for media that is ineligible for AI vision processing
- **THEN** the result SHALL be `skipped` with the eligibility reason
- **AND** the system SHALL NOT obtain a representative image or call Ollama for it

#### Scenario: Permanent runtime failure skips
- **WHEN** a rename operation runs for eligible media but no representative image can be produced
- **THEN** the result SHALL be `skipped` with the permanent reason
- **AND** it SHALL NOT be retried within the same call

#### Scenario: Transient rename failures are reported
- **WHEN** a rename operation fails because Ollama is unavailable, the request times out, or the model returns unusable output
- **THEN** the result SHALL be `failed` with the reason
- **AND** other hashes and actions SHALL continue

#### Scenario: Skipping rename does not affect classify
- **WHEN** a rename action for a hash is skipped
- **THEN** a classify action for that hash SHALL keep its independent outcome

#### Scenario: Eligibility is re-evaluated on the next call
- **WHEN** `process_media` runs again for previously skipped media
- **THEN** the system SHALL recompute eligibility for that media
- **AND** it SHALL process the media only if it is now eligible

## REMOVED Requirements

### Requirement: Rename task independence

**Reason**: The rename task type and its independent scheduling/retry/refresh are removed; rename runs inside `process_media`.

**Migration**: Rename and classify are separate actions within one `process_media` call and no longer have independent queue state.
