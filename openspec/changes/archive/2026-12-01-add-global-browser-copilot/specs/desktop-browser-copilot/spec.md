## ADDED Requirements

### Requirement: Global copilot chat panel

The desktop application SHALL provide a global copilot chat panel on the right side of the browser window. The panel SHALL remain available while the user switches page tabs and SHALL NOT require a dedicated agent content tab.

#### Scenario: Chat across tabs
- **WHEN** the user switches between page tabs
- **THEN** the copilot chat history and composer SHALL remain visible
- **AND** the application SHALL NOT show or require an Agent content tab

#### Scenario: Chat without a page
- **WHEN** no page is loaded or the active tab is at the start page
- **THEN** the copilot panel SHALL remain usable for typing and reading history

### Requirement: Chat turns and assistant replies

The application SHALL persist a global conversation as ordered messages and turns. A user message SHALL start or continue a copilot turn, tool calls within the turn SHALL appear as activity cards, and the assistant SHALL provide a final text reply tied to the run outcome.

#### Scenario: Send a message
- **WHEN** the user submits a chat message
- **THEN** the application SHALL create a persisted user message and turn
- **AND** the assistant reply SHALL stream or appear in the same conversation

#### Scenario: Tool activity
- **WHEN** the assistant calls a browser, tab, or media tool during a turn
- **THEN** the chat SHALL show a compact tool-activity card with status and expandable details

#### Scenario: Restart the application
- **WHEN** the application restarts
- **THEN** the conversation, turns, tool cards, and run outcomes SHALL remain readable

### Requirement: Active-tab browser tools

Copilot browser and media tools SHALL operate on the active page tab by default and MAY accept an explicit tab ID. The tools SHALL NOT depend on a hidden or dedicated agent view.

#### Scenario: Observe the active tab
- **WHEN** the assistant calls observe without a tab ID
- **THEN** it SHALL read the active page tab's URL, title, DOM, media, network entries, and optional screenshot

#### Scenario: Operate a specific tab
- **WHEN** the assistant supplies a valid tab ID
- **THEN** navigation, scroll, wait, observe, history, and media tools SHALL target that tab
- **AND** the assistant SHALL switch to it when user-visible interaction is required

#### Scenario: Navigation tools
- **WHEN** the assistant uses navigate, back, forward, reload, scroll, or wait
- **THEN** the action SHALL apply to the resolved target page tab

### Requirement: Tab control and ownership

The application SHALL let the assistant list page tabs, open a new page tab, activate a tab, and close tabs it owns. User-owned tabs SHALL be protected from silent closure.

#### Scenario: List tabs
- **WHEN** the assistant asks for the tab list
- **THEN** it SHALL receive each tab's ID, title, URL, loading/error state, active flag, and owner

#### Scenario: Open and activate
- **WHEN** the assistant opens a tab for a URL
- **THEN** a new page tab SHALL be created and activated
- **AND** the tab SHALL be marked as AI-owned unless the user later claims it

#### Scenario: Close an AI-owned tab
- **WHEN** the assistant closes a tab it owns
- **THEN** the tab SHALL close and the nearest remaining tab SHALL activate

#### Scenario: Close a user-owned tab
- **WHEN** the assistant requests closing a user-owned tab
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

The application SHALL allow at most one blocking copilot run at a time and SHALL expose pause, resume, stop, and takeover controls for the active run.

#### Scenario: Message during an active run
- **WHEN** the user sends a message while a run is active
- **THEN** the message SHALL be persisted as a queued turn
- **AND** it SHALL be delivered after the active run ends unless the user chooses “中断并发送”
- **AND** the application SHALL NOT start a second concurrent blocking run

#### Scenario: Interrupt and send
- **WHEN** the user chooses “中断并发送” with a new message
- **THEN** the active run SHALL stop and the new message SHALL start a new turn
- **AND** queued messages from the interrupted run SHALL be marked stopped

#### Scenario: Pause and resume
- **WHEN** the user pauses the run
- **THEN** the assistant SHALL stop taking new actions and remain resumable from the same conversation

#### Scenario: Stop
- **WHEN** the user stops the run
- **THEN** the turn SHALL end with a stopped outcome and the chat SHALL remain usable

### Requirement: Tab context awareness

The copilot SHALL know the current tab list and active tab, and SHALL be told when the user changes the active tab.

#### Scenario: User switches tabs
- **WHEN** the user activates a different page tab during a conversation
- **THEN** subsequent tool calls without a tab ID SHALL use the new active tab
- **AND** the conversation SHALL include a compact tab-context update

#### Scenario: Ambiguous multi-tab request
- **WHEN** the user refers to another tab by title or URL
- **THEN** the assistant SHALL resolve it through the tab list or ask the user to choose
