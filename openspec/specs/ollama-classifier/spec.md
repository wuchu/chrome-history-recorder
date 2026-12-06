# Ollama Classifier

## Purpose

Analyze captured media with the app vision module using the invoking task's local OpenAI-compatible vision provider to produce structured, tag-focused classification results that update VFS metadata and the AI-owned tag vocabulary.

## Requirements

### Requirement: Content analysis
The system SHALL analyze captured media content using the task-selected local vision model and produce tag-focused results in a single call. Vision requests SHALL target the provider's OpenAI-compatible `/v1/chat/completions` endpoint with the representative image encoded as a data URL.

#### Scenario: Image analysis
- **WHEN** an image file stored in VFS is processed for classification
- **THEN** the system SHALL use the task-selected vision model to generate tags and canonicalize them against the vocabulary in one call

#### Scenario: Video analysis
- **WHEN** a video file stored in VFS is processed and a representative frame is available
- **THEN** the system SHALL use the task-selected vision model on the frame

#### Scenario: Generate rename result
- **WHEN** a rename task is processed
- **THEN** the system SHALL return a suggested display filename from the task-selected vision model

### Requirement: Classification output
The system SHALL produce structured classification results focused on tags.

#### Scenario: Return classification data
- **WHEN** classification is complete
- **THEN** the system SHALL return generated tags, resolved canonical tags, and a confidence score
- **AND** it SHALL NOT require a category field

### Requirement: AI-generated tag vocabulary
The system SHALL allow the vision classifier to create new tags beyond a predefined list and persist them in the VFS tag vocabulary.

#### Scenario: Generate new tags
- **WHEN** classification identifies content concepts not present in the current vocabulary
- **THEN** the classifier SHALL be allowed to output new tags
- **AND** the system SHALL persist them as vocabulary entries with `created_by = 'ai'`

#### Scenario: Reuse existing tags
- **WHEN** classification identifies a concept that matches an existing vocabulary tag
- **THEN** the classifier SHALL output the existing canonical tag name
- **AND** the system SHALL link the file to that canonical tag

### Requirement: Near-synonym canonicalization
The system SHALL use the local vision model to judge whether newly generated candidate tags are near-synonyms of existing vocabulary tags, and merge them when appropriate.

#### Scenario: Merge near-synonym candidate
- **WHEN** a candidate tag is judged to be a near-synonym of an existing tag
- **THEN** the system SHALL associate the file with the existing canonical tag
- **AND** it SHALL record the candidate as an alias of the canonical tag

#### Scenario: Create tag when no synonym exists
- **WHEN** a candidate tag is judged to have no suitable existing synonym
- **THEN** the system SHALL create a new canonical tag

#### Scenario: Alias cache hit
- **WHEN** a candidate tag has been previously mapped to a canonical tag
- **THEN** the system SHALL reuse the cached mapping without asking the model again

### Requirement: Vocabulary prompt window
The system SHALL limit the tag vocabulary injected into the classification prompt to a bounded top-N set so the prompt stays effective as the vocabulary grows.

#### Scenario: Bound prompt vocabulary
- **WHEN** building the classification prompt
- **THEN** the system SHALL include at most N existing tags, ordered by usage
- **AND** N SHALL be configurable with a safe default

#### Scenario: Candidate outside prompt window
- **WHEN** a candidate matches a vocabulary tag that was not included in the prompt window
- **THEN** the system SHALL still resolve it through normalization and the alias cache where possible

### Requirement: Tag-aware classification prompt
The system SHALL build the classification prompt from a user-editable template that injects the AI-owned tag vocabulary, falling back to a built-in default when no template is set.

#### Scenario: Include available tags in prompt
- **WHEN** building the classification prompt
- **THEN** the system SHALL substitute the bounded top-N list of existing vocabulary tags into the `{{vocabulary}}` placeholder
- **AND** the prompt SHALL instruct the model to reuse an existing tag when it is a near-synonym and to mark genuinely new concepts as new tags

#### Scenario: Prompt format with tags
- **WHEN** the prompt is generated
- **THEN** it SHALL define an unambiguous output format for tags, including a marker for new tags
- **AND** it SHALL NOT restrict the model to only predefined tags

#### Scenario: Use user template when set
- **WHEN** a user-supplied classification template is configured
- **THEN** the system SHALL build the prompt from that template after placeholder substitution

#### Scenario: Fall back to default template
- **WHEN** no classification template is configured
- **THEN** the system SHALL build the prompt from the built-in default template

### Requirement: Non-blocking vision request encoding

The system SHALL encode media payloads for vision requests without synchronously blocking the app process event loop.

#### Scenario: Large media payload does not block the process
- **WHEN** the classifier encodes a large media payload for a vision request
- **THEN** the encoding SHALL be performed in bounded chunks
- **AND** the encoder SHALL yield to the event loop between chunks
- **AND** app event handling SHALL remain responsive during encoding

#### Scenario: Encoding correctness preserved
- **WHEN** a media payload is encoded with the chunked encoder
- **THEN** the resulting base64 SHALL be identical to a whole-buffer base64 encoding of the same bytes

### Requirement: Thumbnail-first representative image

The system SHALL prefer a downscaled thumbnail over the full original media when preparing a representative image for a vision request, reading media in-process via `VFSAPI`.

#### Scenario: Prefer thumbnail for vision request
- **WHEN** the classifier prepares a representative image for a vision request
- **THEN** the system SHALL read the thumbnail in-process before the full original
- **AND** it SHALL use the thumbnail when available

#### Scenario: Fall back to original only when thumbnail unavailable and the original is vision-readable
- **WHEN** no thumbnail is available for a media hash
- **THEN** the system SHALL fall back to the original file read in-process only when its MIME type is a native vision format
- **AND** it SHALL NOT read the original as a fallback for formats the vision model cannot consume

#### Scenario: No representative image is a permanent error
- **WHEN** neither a thumbnail nor a vision-readable original can be produced for a media hash
- **THEN** the classifier SHALL raise a permanent unprocessable-media error with a reason
- **AND** it SHALL NOT send media bytes to the vision backend

### Requirement: Eligibility and permanent media errors

The app vision module SHALL expose AI media eligibility to callers and SHALL distinguish permanent unprocessable-media failures from transient failures.

#### Scenario: Expose eligibility to the app
- **WHEN** the app must decide whether to process a media MIME type
- **THEN** the vision module SHALL provide a pure eligibility decision that does not read media bytes
- **AND** the decision SHALL combine native vision formats, thumbnail-decodable formats supplied by the media layer, and video

#### Scenario: Unsupported format
- **WHEN** a vision request would be prepared for media whose MIME type has no representative-image path
- **THEN** the classifier SHALL raise a permanent `unsupported-format` error
- **AND** the error message SHALL name the MIME type and the affected hash

#### Scenario: No representative video frame
- **WHEN** video frame extraction produces no usable frame
- **THEN** the classifier SHALL raise a permanent `no-representative-frame` error

#### Scenario: Invalid media bytes
- **WHEN** the decoder rejects the stored bytes as invalid
- **THEN** the classifier SHALL raise a permanent `invalid-media` error

#### Scenario: Transient failures stay transient
- **WHEN** the failure is a vision service connection error, request timeout, missing model, HTTP error, or unusable model output
- **THEN** the classifier SHALL NOT raise a permanent unprocessable-media error
- **AND** the task engine SHALL apply the existing retry policy

### Requirement: Chat request concurrency limit

The system SHALL allow at most one in-flight vision request at a time. Requests above the limit SHALL wait in a first-in, first-out queue. The concurrency limit SHALL NOT be user-configurable.

#### Scenario: Single request at a time
- **WHEN** two classify or rename operations start
- **THEN** the system SHALL send only one vision request at a time
- **AND** the second request SHALL remain queued until the first finishes

#### Scenario: Queue preserves order
- **WHEN** multiple operations are waiting for a vision slot
- **THEN** the system SHALL grant slots in arrival order

#### Scenario: Queue time does not consume request timeout
- **WHEN** a vision request waits for a slot before being sent
- **THEN** the system SHALL start the request timeout only after the slot is acquired
- **AND** the queued time SHALL NOT count toward the timeout

#### Scenario: Failure releases the slot
- **WHEN** a vision request fails, times out, or is aborted
- **THEN** the system SHALL release its slot
- **AND** the next queued request SHALL become eligible
