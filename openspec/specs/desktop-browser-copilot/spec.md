# desktop-browser-copilot Specification

## Purpose
TBD - created by archiving change add-global-browser-copilot. Update Purpose after archive.
## Requirements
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

### Requirement: Tab control and ownership

The application SHALL let the assistant list page tabs, open a new page tab, activate a page tab, and close tabs it owns. Section views SHALL be invisible to AI tab tools, and user-owned tabs SHALL be protected from silent closure.

#### Scenario: List page tabs

- **WHEN** the assistant asks for the tab list
- **THEN** it SHALL receive only page tabs with ID, title, URL, loading/error state, active flag, and owner

#### Scenario: Open and activate

- **WHEN** the assistant opens a tab for a URL
- **THEN** a new page tab SHALL be created and activated
- **AND** the tab SHALL be marked as AI-owned unless the user later claims it

#### Scenario: Section view protection

- **WHEN** the assistant requests tab operations
- **THEN** section views SHALL NOT be listed, activated, or closed by AI tools

#### Scenario: Close a user-owned tab

- **WHEN** the assistant requests closing a user-owned page tab
- **THEN** the application SHALL require explicit user confirmation
- **AND** the tab SHALL remain open if confirmation is denied

### Requirement: Takeover and control indicator

The application SHALL expose which tab the AI is controlling and SHALL pause the run when the user takes over or directly interacts with that page.

#### Scenario: AI control indicator
- **WHEN** a run controls a page tab
- **THEN** the tab strip and copilot panel SHALL indicate that the tab is AI-controlled

#### Scenario: User interaction pauses
- **WHEN** the user types, clicks, or otherwise interacts with the active page while the AI controls it
- **THEN** the application SHALL pause the run and show a takeover state
- **AND** the user SHALL be able to resume from the copilot panel

#### Scenario: Sign-in takeover
- **WHEN** the agent detects a sign-in wall or verification challenge
- **THEN** the run SHALL pause in the same tab and the chat SHALL instruct the user to complete authentication

### Requirement: Navigation-only safety

The copilot SHALL remain navigation/observation-only. It SHALL NOT click, type, submit forms, run arbitrary page JavaScript, or perform other state-changing page actions.

#### Scenario: State-changing request
- **WHEN** the user asks the copilot to like, follow, comment, publish, purchase, submit a form, or delete site content
- **THEN** the copilot SHALL refuse and explain that the action is outside the current tool surface

#### Scenario: Domain policy
- **WHEN** a target tab or media URL is excluded by domain policy
- **THEN** navigation, observation, and capture SHALL be blocked for that target

#### Scenario: Page script
- **WHEN** the assistant attempts to evaluate arbitrary scripts or invoke an unregistered tool
- **THEN** the tool guard SHALL reject the call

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

