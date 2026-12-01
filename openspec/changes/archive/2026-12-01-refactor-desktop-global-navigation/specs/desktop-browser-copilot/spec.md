## MODIFIED Requirements

### Requirement: Global copilot chat panel

The desktop application SHALL provide a global copilot chat panel as the sole right-side panel, rendered with the reusable component-based chat surface. The panel SHALL be available across all navigation destinations (首页 / 媒体库 / 下载 / 设置), SHALL be collapsible through a fixed top-right control, and SHALL NOT contain secondary 捕获/下载/设置 sections.

#### Scenario: Chat across destinations
- **WHEN** the user switches between Home page tabs or between navigation destinations (媒体库 / 下载 / 设置)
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
