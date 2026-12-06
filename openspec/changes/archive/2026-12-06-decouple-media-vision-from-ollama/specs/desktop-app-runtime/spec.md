## REMOVED Requirements

### Requirement: Ollama external dependency

**Reason**: The app no longer owns a global Ollama client, availability detection, or model configuration. Media vision is scoped to the provider and model of the invoking automation task.

**Migration**: Bind media automation tasks to a local OpenAI-compatible provider (the Ollama preset qualifies) and select a vision-capable model there. No app-wide Ollama status or model selection is required.

## ADDED Requirements

### Requirement: Task-scoped local vision service

The application SHALL treat the invoking automation task's local provider as the only vision backend for media classification and renaming. The application SHALL NOT require a running Ollama service, probe a vision service globally, discover vision models, or configure a vision model at the app level. Capture and chat SHALL continue to work when no local vision provider is reachable.

#### Scenario: Task vision provider unavailable

- **WHEN** the task's local vision provider is unreachable during media processing
- **THEN** that media item SHALL fail with an actionable reason
- **AND** capture and chat SHALL continue to work

#### Scenario: No global detection or model selection

- **WHEN** the app starts
- **THEN** it SHALL NOT probe a vision service or discover vision models
- **AND** no app-level vision model SHALL be selected or persisted

#### Scenario: Cloud provider remains rejected

- **WHEN** an automation task is bound to a non-loopback provider
- **THEN** media processing SHALL reject the task's vision target
- **AND** no media image SHALL leave the device
