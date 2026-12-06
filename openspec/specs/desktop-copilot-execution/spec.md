# desktop-copilot-execution Specification

## Purpose
TBD - created by archiving change wire-copilot-execution-approval. Update Purpose after archive.
## Requirements
### Requirement: Chat turn execution

Submitting a chat message SHALL start an agent run bound to the turn, and the application SHALL allow at most one blocking chat run at a time.

#### Scenario: Send executes tools

- **WHEN** the user submits a chat message and no blocking run is active
- **THEN** the application SHALL create a run for the turn with the conversation context as its goal
- **AND** the run SHALL have access to the navigation-only browser, tab, and media tool surface
- **AND** the turn SHALL be linked to that run so its steps become the turn's tool activity

#### Scenario: Provider unavailable

- **WHEN** no agent provider is available
- **THEN** sending SHALL fail with a local error and the turn SHALL end as failed
- **AND** the composer SHALL be disabled with an explanation

#### Scenario: Message during an active run

- **WHEN** the user sends a message while a blocking run is active
- **THEN** the message SHALL be persisted with a queued turn and SHALL NOT start a second blocking run

#### Scenario: Interrupt and send

- **WHEN** the user chooses interrupt-and-send with a new message while a run is active
- **THEN** the active run SHALL stop and the new message SHALL start a new run

### Requirement: Assistant output from runs

The assistant reply for a chat turn SHALL be produced from the turn's run: accumulated agent text when available, otherwise a neutral completion summary. Run outcomes SHALL map onto turn statuses.

#### Scenario: Completed with text

- **WHEN** a run completes and the agent produced text
- **THEN** that text SHALL be appended as the turn's assistant message

#### Scenario: Completed without text

- **WHEN** a run completes and the agent produced no text
- **THEN** the turn SHALL receive a neutral completion message instead of a capture-specific count summary

#### Scenario: Failed or stopped run

- **WHEN** a run fails or is stopped
- **THEN** the turn SHALL end as failed or stopped with a reason that does not claim success

#### Scenario: Run limit

- **WHEN** a run reaches its step or duration limit
- **THEN** the turn SHALL end as completed with a message stating the limit was reached

### Requirement: Tool activity projection

Each chat turn linked to a run SHALL expose the run's steps as ordered tool cards with the tool kind, title, status, arguments, and result, updating while the turn is running.

#### Scenario: Running step

- **WHEN** a tool call has started and has not finished
- **THEN** the turn's tool timeline SHALL include a card for it with a started status

#### Scenario: Finished step

- **WHEN** a tool call finishes
- **THEN** its card SHALL show the terminal status and the persisted result text

#### Scenario: Denied step

- **WHEN** the user denies a tool call
- **THEN** its card SHALL end as failed with a reason stating the call was denied

### Requirement: Permission-mode enforcement

The application SHALL enforce the selected permission mode on every tool call of a chat run: `auto` allows the read-only tool set without asking and refuses tools outside it, `ask` requests approval before each tool call except progress reporting, and `full` allows every registered preset tool without asking. The tool guard SHALL admit the full registered preset surface and SHALL reject any tool that is disabled in the catalog. The mode SHALL be read at gate time so a change applies to subsequent calls.

#### Scenario: Auto mode

- **WHEN** the mode is `auto` and the agent calls a tool in the read-only tool set
- **THEN** the call SHALL proceed without an approval request
- **WHEN** the agent calls a registered write tool
- **THEN** the call SHALL be refused without an approval request

#### Scenario: Ask mode

- **WHEN** the mode is `ask` and the agent calls a tool other than progress reporting
- **THEN** an approval request SHALL be raised before the tool executes

#### Scenario: Ask mode progress reporting

- **WHEN** the mode is `ask` and the agent reports progress through the step-reporting tool
- **THEN** the call SHALL proceed without an approval request

#### Scenario: Full mode

- **WHEN** the mode is `full` and the tool is enabled
- **THEN** the call SHALL proceed without an approval request

#### Scenario: Disabled tool

- **WHEN** the agent calls a preset tool that is disabled in the catalog
- **THEN** the tool guard SHALL reject the call before the permission-mode check
- **AND** no approval request SHALL be raised

#### Scenario: Policy still applies

- **WHEN** a tool call violates the domain policy or targets a name outside the registered preset surface in any mode
- **THEN** the tool guard SHALL reject it before the permission-mode check

#### Scenario: Mode change during a run

- **WHEN** the user changes the permission mode while a run is active
- **THEN** the new mode SHALL apply to later tool calls in that run

### Requirement: Approval request lifecycle

A pending approval SHALL identify the request and its turn's thread, SHALL allow exactly an allow or deny resolution, and SHALL never outlive the run that raised it.

#### Scenario: Request raised

- **WHEN** a tool call requires approval
- **THEN** the application SHALL publish a pending approval containing an identifier, title, source, tool name, and arguments
- **AND** at most one approval SHALL be pending
- **AND** the run SHALL remain active while waiting

#### Scenario: Allow

- **WHEN** the user allows a pending approval
- **THEN** the tool call SHALL execute and the pending approval SHALL clear

#### Scenario: Deny

- **WHEN** the user denies a pending approval
- **THEN** the tool SHALL NOT execute, the agent SHALL receive a structured denial result, and the run SHALL remain active

#### Scenario: Thread scoping

- **WHEN** a pending approval belongs to a thread that is not the active thread
- **THEN** the snapshot SHALL NOT expose it, and switching back to that thread SHALL expose it again while it is still pending

#### Scenario: Stop or takeover while pending

- **WHEN** the run is stopped, taken over, or the application exits while an approval is pending
- **THEN** the approval SHALL be resolved as denied and cleared

#### Scenario: Restart

- **WHEN** the application restarts after an approval was pending
- **THEN** the approval SHALL NOT be replayed and the associated turn SHALL be interrupted

### Requirement: Queue and run controls

Pause, resume, stop, and takeover SHALL operate on the active chat run, and queued turns SHALL run in order after it ends.

#### Scenario: Queued count

- **WHEN** the active thread has queued turns
- **THEN** the copilot snapshot SHALL report their count

#### Scenario: Drain the queue

- **WHEN** the active run reaches a terminal state
- **THEN** the oldest queued turn SHALL start next

#### Scenario: Pause and resume

- **WHEN** the user pauses the active run
- **THEN** the run SHALL become resumable from the same conversation, and resume SHALL continue it

#### Scenario: Stop

- **WHEN** the user stops the active run
- **THEN** the run SHALL end as stopped and the chat SHALL remain usable

#### Scenario: Takeover

- **WHEN** the user takes over the active run
- **THEN** the run SHALL pause and the chat SHALL show a takeover state

### Requirement: Restart recovery

After a restart the application SHALL reconcile persisted turns with run state instead of leaving phantom active turns.

#### Scenario: Interrupted turns

- **WHEN** the application restarts and a persisted turn is queued, running, or paused without a live blocking run
- **THEN** the turn SHALL be marked interrupted

#### Scenario: Queue cleared

- **WHEN** the application restarts
- **THEN** any in-memory queued turns SHALL be dropped rather than executed later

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

