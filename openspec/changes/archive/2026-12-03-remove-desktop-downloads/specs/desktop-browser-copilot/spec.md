## MODIFIED Requirements

### Requirement: Global copilot chat panel

The desktop application SHALL provide a global copilot chat panel as the sole right-side panel, rendered with the reusable component-based chat surface. The panel SHALL be available across all navigation destinations (首页 / 媒体库 / 设置), SHALL be collapsible through a fixed top-right control, and SHALL NOT contain secondary 捕获/下载/设置 sections.

#### Scenario: Chat across destinations

- **WHEN** the user switches between Home page tabs or between navigation destinations (媒体库 / 设置)
- **THEN** the copilot chat history and composer SHALL remain available
- **AND** the application SHALL NOT show a dedicated Agent tab or sidebar secondary sections

#### Scenario: Chat without a page

- **WHEN** no page is loaded or a non-Home destination is active
- **THEN** the copilot panel SHALL remain usable for typing and reading history

#### Scenario: Collapse chat

- **WHEN** the user activates the Chat toggle in the fixed top-right control while any destination is active
- **THEN** the right panel SHALL collapse and the active destination's content area SHALL expand
- **AND** expanding it SHALL restore the conversation

#### Scenario: Empty conversation

- **WHEN** the panel has no messages
- **THEN** it SHALL show a welcome/empty state with concise guidance or starter prompts
- **AND** the composer SHALL remain available

### Requirement: Active-tab browser tools

Copilot browser and media tools SHALL operate on the active page tab by default and MAY accept an explicit page-tab ID. Section views SHALL be excluded from targets.

#### Scenario: Observe the active page tab

- **WHEN** the assistant calls observe without a tab ID and a page tab is active
- **THEN** it SHALL read that page tab's URL, title, DOM, media, network entries, and optional screenshot

#### Scenario: A non-Home section is active

- **WHEN** a non-Home destination (媒体库 / 设置) is active and the assistant calls a browser tool without a tab ID
- **THEN** the tool SHALL target the last active page tab or return a structured request for the user to choose
- **AND** it SHALL NOT target the section view

#### Scenario: Operate a specific tab

- **WHEN** the assistant supplies a valid page-tab ID
- **THEN** navigation, scroll, wait, observe, history, and media tools SHALL target that tab
- **AND** the assistant SHALL switch to it when user-visible interaction is required

### Requirement: Tab context awareness

The copilot SHALL know the current page-tab list, active tab, and when the active tab is an app page, and SHALL be told when the user changes the active tab.

#### Scenario: User switches page tabs

- **WHEN** the user activates a different page tab during a conversation
- **THEN** subsequent tool calls without a tab ID SHALL use the new active page tab
- **AND** the conversation SHALL include a compact tab-context update

#### Scenario: User switches to a section

- **WHEN** the user activates 媒体库/设置 during a conversation
- **THEN** the chat context SHALL identify the last active page tab as the AI target
- **AND** AI tab tools SHALL continue to operate only on page tabs

#### Scenario: Ambiguous multi-tab request

- **WHEN** the user refers to another page tab by title or URL
- **THEN** the assistant SHALL resolve it through the page-tab list or ask the user to choose
