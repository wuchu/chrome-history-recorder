## ADDED Requirements

### Requirement: Turn activity feedback

While the active conversation has a non-terminal turn, the chat SHALL render a single activity bubble in the assistant presentation for that turn. The bubble SHALL be derived from the turn's status rather than from the send round-trip, SHALL persist until the turn reaches a terminal state, and SHALL NOT duplicate an assistant reply.

#### Scenario: Activity persists after send

- **WHEN** the user submits a message and the send bridge call returns before the reply is produced
- **THEN** the activity bubble SHALL remain visible for the full turn
- **AND** it SHALL show "正在思考…" until assistant text or reasoning arrives

#### Scenario: Streaming stays visible

- **WHEN** the turn produces assistant text or reasoning deltas
- **THEN** the partial content SHALL render inside the activity bubble in the assistant presentation
- **AND** it SHALL remain visible after the send bridge call returns

#### Scenario: Queued behind a live turn

- **WHEN** a submitted message is queued because another turn is live
- **THEN** the bubble SHALL read "已排队，等待当前任务完成…"
- **AND** it SHALL report the queued count when more than one turn is queued
- **AND** the bubble SHALL switch to the running presentation when the queued turn starts

#### Scenario: Live turn with newer queued messages

- **WHEN** one turn is live and newer messages are queued behind it
- **THEN** the bubble SHALL show the live turn's activity
- **AND** it SHALL include the queued count

#### Scenario: Paused and takeover states

- **WHEN** the turn is paused
- **THEN** the bubble SHALL read "已暂停"
- **WHEN** the turn is waiting for the user to take over
- **THEN** the bubble SHALL read "等待你接管页面…"
- **AND** the tool timeline SHALL remain available beneath the bubble while the turn is non-terminal

#### Scenario: Run status line

- **WHEN** the live turn's run reports activity
- **THEN** the bubble SHALL show a muted status line with the run state and its saved, skipped, and failed counts

#### Scenario: No stale activity

- **WHEN** the newest turn is interrupted, completed, failed, stopped, or answered
- **THEN** no activity bubble SHALL render for it
- **AND** the conversation SHALL keep its persisted messages readable

#### Scenario: Thread switching

- **WHEN** the user switches to a conversation with no live turn
- **THEN** no activity bubble from the previous conversation SHALL render
- **AND** streaming content from the previous conversation SHALL NOT appear

## MODIFIED Requirements

### Requirement: Composer

The composer SHALL be borderless and occupy a single bottom row. The row SHALL place the permission-mode control on the left, showing 自动, 询问, or 完全, and on the right a model dropdown plus a 22×22 solid primary circular button with a 12px icon that switches between send and stop in the same slot. Enter SHALL send and Shift+Enter SHALL insert a newline. The button and permission control SHALL be disabled while a send is not allowed. The model dropdown SHALL group available models by provider and SHALL label each choice with the provider name and model name.

#### Scenario: Send state

- **WHEN** the composer contains text and no turn is running
- **THEN** the circular button SHALL show a send icon
- **WHEN** the user activates it or presses Enter
- **THEN** the message SHALL be sent

#### Scenario: Stop state

- **WHEN** the active conversation has a turn that is running, paused, or waiting for the user
- **THEN** the circular button SHALL show a stop icon in the same 22×22 slot
- **AND** it SHALL keep showing the stop icon for as long as that turn remains non-terminal, independent of the send bridge call
- **WHEN** the user activates it
- **THEN** the active turn SHALL stop
- **AND** messages submitted while the turn is live SHALL queue instead of replacing the turn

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
