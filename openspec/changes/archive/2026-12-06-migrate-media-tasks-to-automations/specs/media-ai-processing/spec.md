## ADDED Requirements

### Requirement: Batch media processing operation

The app SHALL expose a `processMedia` operation that processes a bounded batch of media hashes with the requested AI actions. The operation SHALL accept `hashes` and `actions`, where `actions` is a non-empty subset of `classify` and `rename`, SHALL deduplicate hashes, and SHALL process at most 50 unique hashes per call. The operation SHALL reuse the existing Ollama vision client, classification prompt, rename prompt, and media eligibility decision.

#### Scenario: Classify a batch

- **WHEN** `processMedia` receives hashes with `actions: ["classify"]`
- **THEN** it SHALL generate tags for each eligible hash with the Ollama vision model
- **AND** it SHALL apply the resulting tags to each media item
- **AND** it SHALL emit a tags update event once the batch finishes

#### Scenario: Rename a batch

- **WHEN** `processMedia` receives hashes with `actions: ["rename"]`
- **THEN** it SHALL generate a display filename for each eligible hash
- **AND** it SHALL store it as the media display filename without renaming the content-addressed blob

#### Scenario: Both actions

- **WHEN** `processMedia` receives both actions
- **THEN** each eligible hash SHALL receive both processing steps
- **AND** a rename failure for one hash SHALL NOT prevent its classification or other hashes

#### Scenario: Deduplicate and cap

- **WHEN** the request contains duplicate hashes or more than 50 unique hashes
- **THEN** duplicates SHALL be processed once
- **AND** only the first 50 unique hashes SHALL be processed
- **AND** the result SHALL report the total requested and included counts

### Requirement: Eligibility and skip outcomes

`processMedia` SHALL NOT send ineligible or unavailable media to Ollama. Unknown, deleted, or trashed hashes and media that fail eligibility SHALL produce a `skipped` outcome with a human-readable reason. A batch SHALL continue after individual skips or failures.

#### Scenario: Ineligible media is skipped

- **WHEN** a hash is not eligible for AI vision processing
- **THEN** its result SHALL be `skipped` with the eligibility reason
- **AND** no representative image SHALL be produced and no vision request SHALL be sent

#### Scenario: Unavailable or trashed media is skipped

- **WHEN** a hash has no metadata, is deleted, or is in the trash
- **THEN** its result SHALL be `skipped` with a reason
- **AND** the rest of the batch SHALL continue

#### Scenario: Permanent unprocessable media

- **WHEN** an eligible hash cannot produce a representative image
- **THEN** its result SHALL be `skipped` with the permanent reason
- **AND** it SHALL NOT be retried within the same call

#### Scenario: Transient failure is reported

- **WHEN** Ollama is unavailable, a request times out, or model output is unusable
- **THEN** that hash's result SHALL be `failed` with the error reason
- **AND** other hashes SHALL continue processing

### Requirement: Result reporting

`processMedia` SHALL return a per-hash result list and aggregate counts. Each result SHALL include the hash, the outcome (`processed`, `skipped`, or `failed`), applied tags or filename when available, and a reason for non-processed outcomes. The operation SHALL NOT throw for individual hash failures.

#### Scenario: Summary returned

- **WHEN** a batch completes
- **THEN** the caller SHALL receive processed, skipped, and failed counts plus per-hash results
- **AND** the result SHALL identify which actions ran for each processed hash

#### Scenario: Automation run reports results

- **WHEN** an automation run invokes `processMedia`
- **THEN** the tool result SHALL summarize the batch counts and non-processed reasons
- **AND** the run SHALL remain successful even when some hashes were skipped or failed
