## MODIFIED Requirements

### Requirement: Batch media processing operation

The app SHALL expose a `processMedia` operation that processes a bounded batch of media hashes with the requested AI actions. The operation SHALL accept `hashes` and `actions`, where `actions` is a non-empty subset of `classify` and `rename`, SHALL deduplicate hashes, and SHALL process at most 50 unique hashes per call. The operation SHALL use the provider and model of the invoking automation task as its vision target, together with the existing classification prompt, rename prompt, and media eligibility decision.

#### Scenario: Classify a batch

- **WHEN** `processMedia` receives hashes with `actions: ["classify"]`
- **THEN** it SHALL generate tags for each eligible hash with the task-selected local vision model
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

## ADDED Requirements

### Requirement: Task-scoped local vision target

The desktop SHALL resolve the provider and model of the automation task that invoked `process_media` and SHALL send that target with the batch. The target SHALL be restricted to loopback providers. The app SHALL derive the native Ollama endpoint by removing a trailing slash and a trailing `/v1` from the provider base URL, SHALL validate that the endpoint is an HTTP(S) loopback address, and SHALL use the task model rather than the legacy app-level vision model.

#### Scenario: Use the task model

- **WHEN** `process_media` runs from an automation task bound to a local provider and model
- **THEN** the backend SHALL call the native `/api/chat` endpoint derived from the provider base URL using the task's model
- **AND** the legacy app-level vision model SHALL NOT influence the request

#### Scenario: Derive the native endpoint

- **WHEN** the task provider base URL is `http://localhost:11434/v1`
- **THEN** the backend SHALL use `http://localhost:11434` for `/api/chat`
- **AND** a base URL without a `/v1` suffix SHALL be used unchanged

#### Scenario: Reject a cloud provider

- **WHEN** the invoking task is bound to a provider whose base URL is not loopback
- **THEN** the `process_media` tool SHALL fail with a reason stating that media processing requires a local model
- **AND** no media image SHALL be sent off the device

#### Scenario: Reject a non-loopback backend target

- **WHEN** `processMedia` receives a vision endpoint that is not an HTTP(S) loopback address
- **THEN** the operation SHALL return an error
- **AND** it SHALL NOT make a request to that endpoint

### Requirement: Vision model capability failure

When the selected model cannot accept image input or returns unusable output, the operation SHALL report that hash as `failed` with a readable reason and SHALL continue processing the rest of the batch.

#### Scenario: Text-only model fails per hash

- **WHEN** an eligible hash is processed with a model that rejects image input
- **THEN** that hash's result SHALL be `failed` with the model's error or a readable fallback reason
- **AND** the remaining hashes SHALL continue processing
