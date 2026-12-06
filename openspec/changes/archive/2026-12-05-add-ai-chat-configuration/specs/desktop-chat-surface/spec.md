## MODIFIED Requirements

### Requirement: Composer

The composer SHALL be borderless and occupy a single bottom row. The row SHALL place the permission-mode control on the left, showing 自动, 询问, or 完全, and on the right a model dropdown plus a 22×22 solid primary circular button with a 12px icon that switches between send and stop in the same slot. Enter SHALL send and Shift+Enter SHALL insert a newline. The button and permission control SHALL be disabled while a send is not allowed. The model dropdown SHALL group available models by provider and SHALL label each choice with the provider name and model name.

#### Scenario: Send state

- **WHEN** the composer contains text and no turn is running
- **THEN** the circular button SHALL show a send icon
- **WHEN** the user activates it or presses Enter
- **THEN** the message SHALL be sent

#### Scenario: Stop state

- **WHEN** a turn is running
- **THEN** the circular button SHALL show a stop icon in the same 22×22 slot
- **WHEN** the user activates it
- **THEN** the active turn SHALL stop

#### Scenario: Permission mode

- **WHEN** the user selects 自动, 询问, or 完全
- **THEN** the selection SHALL be shown in the composer
- **AND** the selection SHALL persist across restarts

#### Scenario: Model dropdown

- **WHEN** the user opens the model dropdown
- **THEN** it SHALL list the models of every configured provider, grouped by provider
- **AND** it SHALL mark the current provider and model
- **WHEN** the user selects a model
- **THEN** the composer SHALL show that provider and model
- **AND** subsequent chat runs SHALL use that provider and model
- **AND** the selection SHALL persist across restarts

#### Scenario: Disabled composer

- **WHEN** no chat provider is available or the chat is initializing
- **THEN** the composer SHALL be disabled with a visible explanation that identifies the missing provider configuration
