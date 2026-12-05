## MODIFIED Requirements

### Requirement: Global copilot chat panel

The desktop application SHALL provide a global copilot chat surface as the sole right-side Chat surface, presented in a dedicated chat sidecar window in windowed mode and a docked right column when the main window is fullscreen or has insufficient space beside it. The surface SHALL be available across all navigation destinations (首页 / 媒体库 / 设置), SHALL be collapsible through a fixed top-right control, and SHALL NOT contain secondary 捕获/下载/设置 sections.

#### Scenario: Chat across destinations

- **WHEN** the user switches between Home page tabs or between navigation destinations (媒体库 / 设置)
- **THEN** the copilot chat history and composer SHALL remain available
- **AND** the application SHALL NOT show a dedicated Agent tab or sidebar secondary sections

#### Scenario: Chat without a page

- **WHEN** no page is loaded or a non-Home destination is active
- **THEN** the copilot surface SHALL remain usable for typing and reading history

#### Scenario: Collapse chat

- **WHEN** the user activates the Chat toggle in the fixed top-right control while any destination is active
- **THEN** a floating chat SHALL be hidden, or a docked chat SHALL collapse, and the conversation SHALL remain persisted
- **AND** expanding it SHALL restore the conversation
- **AND** the active destination's content width SHALL change only in the docked presentation

#### Scenario: Empty conversation

- **WHEN** the active conversation has no messages
- **THEN** the surface SHALL show a welcome/empty state with concise guidance or starter prompts
- **AND** the composer SHALL remain available

### Requirement: Chat turns and assistant replies

The application SHALL persist conversations as ordered messages and turns scoped to a conversation thread. The chat SHALL remain conversation-first: user messages SHALL render as right-aligned filled bubbles, assistant replies SHALL render as full-width text without a bubble, tool activity SHALL render as a collapsible timeline beneath the turn, and a compact status strip SHALL keep run controls available.

#### Scenario: Send a message

- **WHEN** the user submits a chat message
- **THEN** the application SHALL create a persisted user message and turn in the active thread
- **AND** the assistant reply SHALL appear as full-width text in the same conversation

#### Scenario: Tool activity timeline

- **WHEN** the assistant calls a browser, tab, or media tool during a turn
- **THEN** the chat SHALL show a collapsible timeline group headed with the number of tools run
- **AND** the group SHALL be expanded while the turn is running and collapse when it ends
- **AND** a collapsed row SHALL show the status, tool name, and first line of the arguments
- **AND** expanding a row SHALL show the full arguments and result

#### Scenario: Restart the application

- **WHEN** the application restarts
- **THEN** the active conversation's messages, turns, tool activity, and run outcomes SHALL remain readable
- **AND** the history drawer SHALL list the persisted conversations

#### Scenario: Approval request

- **WHEN** a turn has a pending tool approval
- **THEN** the chat SHALL render an approval card with the title, source, and tool name always visible
- **AND** the arguments SHALL stay inside a closed disclosure until expanded
