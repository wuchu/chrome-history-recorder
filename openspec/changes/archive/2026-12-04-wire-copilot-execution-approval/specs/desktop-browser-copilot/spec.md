## MODIFIED Requirements

### Requirement: Chat turns and assistant replies

The application SHALL persist conversations as ordered messages and turns scoped to a conversation thread. The chat SHALL remain conversation-first: user messages SHALL render as right-aligned filled bubbles, assistant replies SHALL render as full-width text without a bubble, tool activity SHALL render as a collapsible timeline beneath the turn, and a compact status strip SHALL keep run controls available. A chat turn SHALL execute an agent run bound to it, and its assistant reply and tool activity SHALL come from that run.

#### Scenario: Send a message

- **WHEN** the user submits a chat message
- **THEN** the application SHALL create a persisted user message and turn in the active thread
- **AND** it SHALL start an agent run bound to the turn
- **AND** the assistant reply SHALL appear as full-width text in the same conversation when the run produces text

#### Scenario: Conversation without tools

- **WHEN** the user asks a question that needs no browser or media tool
- **THEN** the turn SHALL end with the assistant reply and no tool timeline group

#### Scenario: Tool activity timeline

- **WHEN** the assistant calls a browser, tab, or media tool during a turn
- **THEN** the chat SHALL show a collapsible timeline group headed with the number of tools run
- **AND** the group SHALL be expanded while the turn is running and collapse when it ends
- **AND** a collapsed row SHALL show the status, tool name, and first line of the arguments
- **AND** expanding a row SHALL show the full arguments and result

#### Scenario: Restart the application

- **WHEN** the application restarts
- **THEN** the active conversation's messages, turns, tool activity, and run outcomes SHALL remain readable
- **AND** turns whose runs can no longer continue SHALL be marked interrupted
- **AND** the history drawer SHALL list the persisted conversations

#### Scenario: Approval request

- **WHEN** a turn has a pending tool approval
- **THEN** the chat SHALL render an approval card with the title, source, and tool name always visible
- **AND** the arguments SHALL stay inside a closed disclosure until expanded
- **AND** allowing or denying SHALL resolve the pending call

### Requirement: Chat and run lifecycle

The application SHALL allow at most one blocking copilot run at a time and SHALL expose pause, resume, stop, and takeover controls for the active run. Queued turns SHALL be reported in the state and SHALL start in order after the active run ends.

#### Scenario: Message during an active run

- **WHEN** the user sends a message while a run is active
- **THEN** the message SHALL be persisted as a queued turn
- **AND** it SHALL be delivered after the active run ends unless the user chooses “中断并发送”
- **AND** the application SHALL NOT start a second concurrent blocking run

#### Scenario: Queued count reported

- **WHEN** the active thread has queued turns
- **THEN** the copilot state SHALL report the number of queued turns for that thread

#### Scenario: Interrupt and send

- **WHEN** the user chooses “中断并发送” with a new message
- **THEN** the active run SHALL stop and the new message SHALL start a new turn
- **AND** queued messages from the interrupted run SHALL be marked stopped

#### Scenario: Pause and resume

- **WHEN** the user pauses the run
- **THEN** the assistant SHALL stop taking new actions and remain resumable from the same conversation
- **WHEN** the user resumes the run
- **THEN** the run SHALL continue from the same conversation

#### Scenario: Stop

- **WHEN** the user stops the run
- **THEN** the turn SHALL end with a stopped outcome and the chat SHALL remain usable

#### Scenario: Approval wait keeps the run blocking

- **WHEN** a run is waiting for a tool approval
- **THEN** it SHALL remain the single blocking run and SHALL NOT start another run

## ADDED Requirements

### Requirement: Permission-mode enforcement

The application SHALL enforce the chat permission mode on tool execution: `auto` allows the read-only tool set without asking, `ask` requests approval before each tool call except progress reporting, and `full` allows every registered tool without asking. The navigation-only tool surface and domain policy SHALL apply in every mode.

#### Scenario: Auto mode

- **WHEN** the mode is `auto` and a tool in the read-only set is called
- **THEN** it SHALL execute without an approval request

#### Scenario: Ask mode

- **WHEN** the mode is `ask` and a tool other than progress reporting is called
- **THEN** the application SHALL request approval before executing it

#### Scenario: Full mode

- **WHEN** the mode is `full`
- **THEN** registered tool calls SHALL execute without an approval request

#### Scenario: Safety unchanged

- **WHEN** any mode is selected and a call violates domain policy or targets an unregistered tool
- **THEN** the tool guard SHALL reject the call
- **AND** no approval SHALL override that rejection
