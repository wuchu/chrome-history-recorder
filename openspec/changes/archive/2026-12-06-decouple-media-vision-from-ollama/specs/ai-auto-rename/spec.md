## MODIFIED Requirements

### Requirement: Unprocessable media is skipped, not retried

The rename operation SHALL share the AI media eligibility decision with classification. Ineligible media and permanent unprocessable-media failures SHALL produce a skipped outcome without a vision call.

#### Scenario: Ineligible media is never sent to the model

- **WHEN** a rename operation is requested for media that is ineligible for AI vision processing
- **THEN** the result SHALL be `skipped` with the eligibility reason
- **AND** the system SHALL NOT obtain a representative image or call the vision backend for it

#### Scenario: Permanent runtime failure skips

- **WHEN** a rename operation runs for eligible media but no representative image can be produced
- **THEN** the result SHALL be `skipped` with the permanent reason
- **AND** it SHALL NOT be retried within the same call

#### Scenario: Transient rename failures are reported

- **WHEN** a rename operation fails because the local vision service is unavailable, the request times out, or the model returns unusable output
- **THEN** the result SHALL be `failed` with the reason
- **AND** other hashes and actions SHALL continue

#### Scenario: Skipping rename does not affect classify

- **WHEN** a rename action for a hash is skipped
- **THEN** a classify action for that hash SHALL keep its independent outcome

#### Scenario: Eligibility is re-evaluated on the next call

- **WHEN** `process_media` runs again for previously skipped media
- **THEN** the system SHALL recompute eligibility for that media
- **AND** it SHALL process the media only if it is now eligible
