## MODIFIED Requirements

### Requirement: Eligibility and skip outcomes

`processMedia` SHALL NOT send ineligible or unavailable media to the vision backend. Unknown, deleted, or trashed hashes and media that fail eligibility SHALL produce a `skipped` outcome with a human-readable reason. A batch SHALL continue after individual skips or failures.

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

- **WHEN** the local vision service is unavailable, a request times out, or model output is unusable
- **THEN** that hash's result SHALL be `failed` with the error reason
- **AND** other hashes SHALL continue processing

### Requirement: Task-scoped local vision target

The desktop SHALL resolve the provider and model of the automation task that invoked `process_media` and SHALL send that target with the batch as `{ baseUrl, model }`. The target SHALL be restricted to loopback providers whose API is OpenAI-compatible chat completions. The app SHALL validate that the base URL is an HTTP(S) loopback address, SHALL normalize it by trimming trailing slashes and appending `/v1` when absent, and SHALL use the task model rather than any app-level vision model.

#### Scenario: Use the task provider and model

- **WHEN** `process_media` runs from an automation task bound to a local OpenAI-compatible provider and model
- **THEN** the backend SHALL send the vision request to that provider's `/v1/chat/completions` endpoint using the task model
- **AND** no app-level vision model or endpoint SHALL influence the request

#### Scenario: Normalize the base URL

- **WHEN** the task provider base URL is `http://localhost:11434/v1`
- **THEN** the backend SHALL call `http://localhost:11434/v1/chat/completions`
- **AND** a base URL without a `/v1` suffix SHALL have `/v1` appended

#### Scenario: Reject a cloud provider

- **WHEN** the invoking task is bound to a provider whose base URL is not loopback
- **THEN** the `process_media` tool SHALL fail with a reason stating that media processing requires a local vision service
- **AND** no media image SHALL be sent off the device

#### Scenario: Reject a non-OpenAI-compatible provider

- **WHEN** the invoking task is bound to a local provider whose API is not OpenAI-compatible chat completions
- **THEN** the `process_media` tool SHALL fail with a reason naming the supported protocol
- **AND** no vision request SHALL be made

#### Scenario: Reject a non-loopback backend target

- **WHEN** `processMedia` receives a vision base URL that is not an HTTP(S) loopback address
- **THEN** the operation SHALL return an error
- **AND** it SHALL NOT make a request to that endpoint
