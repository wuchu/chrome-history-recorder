## MODIFIED Requirements

### Requirement: Global copilot chat panel

The desktop application SHALL provide a global copilot chat panel as the sole right-side panel, rendered with the reusable component-based chat surface. The panel SHALL remain available while the user switches tabs, SHALL be collapsible through the global top-right controls, and SHALL NOT contain secondary 捕获/下载/设置 sections.

#### Scenario: Chat across tabs

- **WHEN** the user switches between page tabs or app tabs
- **THEN** the copilot chat history and composer SHALL remain available
- **AND** the application SHALL NOT show a dedicated Agent tab or sidebar secondary sections

#### Scenario: Chat without a page

- **WHEN** no page is loaded or the active tab is an app tab
- **THEN** the copilot panel SHALL remain usable for typing and reading history

#### Scenario: Collapse chat

- **WHEN** the user activates the Chat toggle in the global top-right control group
- **THEN** the right panel SHALL collapse and the content area SHALL expand
- **AND** expanding it SHALL restore the conversation

#### Scenario: Empty conversation

- **WHEN** the panel has no messages
- **THEN** it SHALL show a welcome/empty state with concise guidance or starter prompts
- **AND** the composer SHALL remain available

### Requirement: Chat turns and assistant replies

The application SHALL persist a global conversation as ordered messages and turns. The chat SHALL remain conversation-first with component-rendered bubbles, a sender-style composer, a compact status strip, and tool activity summarized in an expandable thought/activity surface rather than a primary event log.

#### Scenario: Send a message

- **WHEN** the user submits a chat message
- **THEN** the application SHALL create a persisted user message and turn
- **AND** the assistant reply SHALL appear as a message bubble in the same conversation

#### Scenario: Compact tool activity

- **WHEN** the assistant calls a browser, tab, or media tool during a turn
- **THEN** the chat SHALL show compact tool/thought activity with status and expandable details
- **AND** tool details SHALL not dominate the conversation by default

#### Scenario: Restart the application

- **WHEN** the application restarts
- **THEN** the conversation, turns, tool activity, and run outcomes SHALL remain readable
