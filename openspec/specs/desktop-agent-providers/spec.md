# desktop-agent-providers Specification

## Purpose
TBD - created by archiving change add-ai-chat-configuration. Update Purpose after archive.
## Requirements
### Requirement: Multiple provider registry

The application SHALL support any number of configured agent providers. Each provider SHALL define a stable id, display name, API kind (`openai-completions`, `openai-responses`, `anthropic-messages`, or `google-generative-ai`), an http(s) base URL, a model catalog, and optional request headers, auth-header behavior, and compatibility overrides. Provider ids SHALL be unique and SHALL match `[A-Za-z0-9._-]+`.

#### Scenario: Add a provider

- **WHEN** the user saves a new provider with a unique id, a name, an API kind, a base URL, and at least one model
- **THEN** the application SHALL persist it in the provider registry
- **AND** it SHALL appear in the provider list and in the chat model catalog

#### Scenario: Save from the settings form

- **WHEN** the user submits the provider form in 设置 › AI › 提供商 with a valid draft
- **THEN** the application SHALL return a success result for the save request
- **AND** the saved provider SHALL appear in the provider list and chat model catalog without a restart

#### Scenario: Duplicate provider id

- **WHEN** the user saves a provider whose id already exists
- **THEN** the application SHALL update the existing provider instead of creating a second entry

#### Scenario: Invalid provider input

- **WHEN** the base URL is not http(s), the model catalog is empty, or the id contains unsupported characters
- **THEN** the application SHALL reject the save with a readable error
- **AND** the existing registry SHALL remain unchanged

#### Scenario: Remove a provider

- **WHEN** the user removes a provider
- **THEN** the application SHALL delete its registry entry and its stored secret
- **AND** a chat selection that referenced it SHALL become invalid

#### Scenario: Active provider

- **WHEN** the user marks a provider as active
- **THEN** the active provider SHALL be used as the default for capture agent runs
- **AND** the selection SHALL persist across restarts

### Requirement: Provider presets and custom providers

The application SHALL offer presets (OpenAI, Anthropic, Gemini, OpenRouter, DeepSeek, Groq, Ollama, and custom) that prefill the API kind, base URL, and auth behavior. Ollama SHALL be represented as a local OpenAI-compatible provider. A custom provider SHALL require an explicit API kind because authentication and request shape differ between APIs.

#### Scenario: Apply a preset

- **WHEN** the user selects a preset while adding a provider
- **THEN** the form SHALL be prefilled with that preset's API kind, base URL, and auth behavior
- **AND** the user SHALL still be able to edit the values before saving

#### Scenario: Custom OpenAI-compatible endpoint

- **WHEN** the user adds a custom provider with an OpenAI-compatible base URL and a static API key
- **THEN** the provider SHALL be usable for chat without any Ollama installation

### Requirement: Provider secrets and consent

Provider secrets SHALL be stored in the macOS Keychain under the profile-scoped service name and the provider id as the account, and SHALL NOT be written to the provider config file, logs, or renderer-visible payloads. A non-local provider SHALL require an explicit consent grant before it is used; consent SHALL record when it was granted and what leaves the device.

#### Scenario: Save a secret

- **WHEN** the user enters an API key for a provider
- **THEN** the secret SHALL be written to the Keychain
- **AND** the provider payload returned to the renderer SHALL only report that a secret exists

#### Scenario: Missing secret

- **WHEN** a provider is selected but no secret exists in the Keychain
- **THEN** the provider SHALL be reported as unavailable with a readable reason
- **AND** a chat run SHALL fail locally without starting the worker

#### Scenario: Consent required

- **WHEN** a provider's base URL is not localhost and consent has not been granted
- **THEN** the provider SHALL NOT be used for a run
- **AND** the UI SHALL request consent and explain what data is sent

#### Scenario: Local provider

- **WHEN** the provider is local (for example Ollama on localhost)
- **THEN** no consent SHALL be required

### Requirement: Provider availability and chat gating

The application SHALL determine availability per provider from its configuration, its secret presence, and for local endpoints its reachability. Chat availability SHALL be gated by the selected chat provider, not by Ollama, and the agent host SHALL be created when at least one provider is configured.

#### Scenario: Cloud provider without Ollama

- **WHEN** Ollama is not installed and a configured cloud provider with a valid secret is selected for chat
- **THEN** chat SHALL start normally using that provider

#### Scenario: No available provider

- **WHEN** no configured provider is usable
- **THEN** the chat SHALL be disabled with an explanation naming the missing configuration
- **AND** sending an existing draft SHALL NOT start a run

#### Scenario: Provider status

- **WHEN** the chat surface or settings page queries provider status
- **THEN** it SHALL receive the active provider, the selected chat provider, and a degraded reason when applicable

### Requirement: Provider connection test

The application SHALL provide an on-demand connection test for a provider that reports success, authentication failure, or network failure without exposing the secret.

#### Scenario: Successful test

- **WHEN** the user tests a provider with valid configuration and credentials
- **THEN** the application SHALL report success and the detected model list when the endpoint supports it

#### Scenario: Failed test

- **WHEN** the provider rejects the credentials or is unreachable
- **THEN** the application SHALL report a readable failure and SHALL NOT change the provider's saved state

### Requirement: Provider config migration and persistence

The application SHALL persist the provider registry atomically in the profile-scoped user data directory with owner-only permissions. A version 1 config SHALL be migrated to version 2 without losing the Ollama endpoint/model, the cloud provider, or its Keychain secret, and the original file SHALL be retained as a backup.

#### Scenario: Migrate a version 1 config

- **WHEN** the application loads a version 1 `agent-provider.json`
- **THEN** it SHALL write a version 2 registry containing the Ollama provider and, when present, the cloud provider with its consent
- **AND** the active provider SHALL map from the version 1 selection
- **AND** a backup of the version 1 file SHALL be kept

#### Scenario: Invalid provider entry

- **WHEN** one provider entry in the stored config is invalid
- **THEN** the application SHALL skip that entry with a warning
- **AND** the remaining providers SHALL load

