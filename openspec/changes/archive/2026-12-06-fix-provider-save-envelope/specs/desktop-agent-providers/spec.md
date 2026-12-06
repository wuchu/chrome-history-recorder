## MODIFIED Requirements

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
