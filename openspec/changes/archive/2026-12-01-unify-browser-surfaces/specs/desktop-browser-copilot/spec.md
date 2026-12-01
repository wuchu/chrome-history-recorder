## MODIFIED Requirements

### Requirement: Global copilot chat panel

The desktop application SHALL provide a global copilot chat panel as the sole right-side panel. The panel SHALL remain available while the user switches tabs, SHALL be collapsible through the global top-right controls, and SHALL NOT contain secondary 捕获/下载/设置 sections.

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

### Requirement: Chat turns and assistant replies

The application SHALL persist a global conversation as ordered messages and turns. The chat SHALL remain conversation-first: user/assistant messages, a compact status strip, and tool activity summarized as one-line expandable rows rather than a primary event log.

#### Scenario: Send a message

- **WHEN** the user submits a chat message
- **THEN** the application SHALL create a persisted user message and turn
- **AND** the assistant reply SHALL appear in the same conversation

#### Scenario: Compact tool activity

- **WHEN** the assistant calls a browser, tab, or media tool during a turn
- **THEN** the chat SHALL show a one-line tool row with status and expandable details
- **AND** tool details SHALL not dominate the conversation by default

#### Scenario: Restart the application

- **WHEN** the application restarts
- **THEN** the conversation, turns, tool rows, and run outcomes SHALL remain readable

### Requirement: Active-tab browser tools

Copilot browser and media tools SHALL operate on the active page tab by default and MAY accept an explicit page-tab ID. App tabs SHALL be excluded from targets.

#### Scenario: Observe the active page tab

- **WHEN** the assistant calls observe without a tab ID and a page tab is active
- **THEN** it SHALL read that page tab's URL, title, DOM, media, network entries, and optional screenshot

#### Scenario: Active app tab

- **WHEN** an app tab is active and the assistant calls a browser tool without a tab ID
- **THEN** the tool SHALL target the last active page tab or return a structured request for the user to choose
- **AND** it SHALL NOT target the app tab

#### Scenario: Operate a specific tab

- **WHEN** the assistant supplies a valid page-tab ID
- **THEN** navigation, scroll, wait, observe, history, and media tools SHALL target that tab
- **AND** the assistant SHALL switch to it when user-visible interaction is required

### Requirement: Tab control and ownership

The application SHALL let the assistant list page tabs, open a new page tab, activate a page tab, and close tabs it owns. App tabs SHALL be invisible to AI tab tools, and user-owned tabs SHALL be protected from silent closure.

#### Scenario: List page tabs

- **WHEN** the assistant asks for the tab list
- **THEN** it SHALL receive only page tabs with ID, title, URL, loading/error state, active flag, and owner

#### Scenario: Open and activate

- **WHEN** the assistant opens a tab for a URL
- **THEN** a new page tab SHALL be created and activated
- **AND** the tab SHALL be marked as AI-owned unless the user later claims it

#### Scenario: App tab protection

- **WHEN** the assistant requests tab operations
- **THEN** app tabs SHALL NOT be listed, activated, or closed by AI tools

#### Scenario: Close a user-owned tab

- **WHEN** the assistant requests closing a user-owned page tab
- **THEN** the application SHALL require explicit user confirmation
- **AND** the tab SHALL remain open if confirmation is denied

### Requirement: Tab context awareness

The copilot SHALL know the current page-tab list, active tab, and when the active tab is an app page, and SHALL be told when the user changes the active tab.

#### Scenario: User switches page tabs

- **WHEN** the user activates a different page tab during a conversation
- **THEN** subsequent tool calls without a tab ID SHALL use the new active page tab
- **AND** the conversation SHALL include a compact tab-context update

#### Scenario: User opens an app tab

- **WHEN** the user activates 媒体库/设置/下载 during a conversation
- **THEN** the chat context SHALL show the app tab and identify the last active page tab as the AI target
- **AND** AI tab tools SHALL continue to operate only on page tabs

#### Scenario: Ambiguous multi-tab request

- **WHEN** the user refers to another page tab by title or URL
- **THEN** the assistant SHALL resolve it through the page-tab list or ask the user to choose
