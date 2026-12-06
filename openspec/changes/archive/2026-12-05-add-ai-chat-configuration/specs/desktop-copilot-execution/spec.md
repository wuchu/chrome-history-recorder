## MODIFIED Requirements

### Requirement: Chat model selection

The selected chat model SHALL apply to new chat runs without changing the capture agent's model. The selection SHALL identify both a provider and a model from that provider's configured model catalog, SHALL be validated before a run starts, and SHALL persist across restarts. The capture agent SHALL continue to use the active provider.

#### Scenario: Model change before send

- **WHEN** the user selects a provider and model and sends a message
- **THEN** the new run SHALL use the selected provider and model
- **AND** the capture agent's provider and model SHALL remain unchanged

#### Scenario: Model change during a run

- **WHEN** the user selects a different provider or model while a run is active
- **THEN** the active run SHALL continue on its current provider and model
- **AND** later runs SHALL use the new selection

#### Scenario: Selection no longer valid

- **WHEN** the selected provider is removed, loses its secret, or no longer lists the selected model before a run starts
- **THEN** the application SHALL reject the selection with a readable error
- **AND** the composer SHALL prompt the user to choose a valid model

#### Scenario: No provider configured

- **WHEN** no provider is configured for chat
- **THEN** sending SHALL fail with a local error and the turn SHALL end as failed
- **AND** the composer SHALL be disabled with an explanation
