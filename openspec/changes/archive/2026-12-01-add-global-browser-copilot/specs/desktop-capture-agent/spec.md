## MODIFIED Requirements

### Requirement: Visible progress and persistence

The application SHALL expose agent progress through the active page tab, the global copilot chat, and persisted run records that survive application restarts.

#### Scenario: Watch a run

- **WHEN** an agent run is active
- **THEN** the user SHALL see the operations in the affected page tab
- **AND** the copilot panel SHALL show the current turn, step, saved count, skipped count, and recent tool activity

#### Scenario: Inspect a decision

- **WHEN** the user expands a tool-activity card or run event
- **THEN** the application SHALL show the candidate, the AI decision, and the reason

#### Scenario: Restart during a run

- **WHEN** the application restarts while a run is paused or interrupted
- **THEN** the run record and completed steps SHALL remain available for review
- **AND** the run SHALL NOT silently resume without an explicit user action

### Requirement: Run control

The user SHALL be able to pause, resume, stop, and take over an agent run at any time from the global copilot panel.

#### Scenario: Pause a run

- **WHEN** the user pauses a run
- **THEN** the agent SHALL stop taking new actions after the current action completes
- **AND** the run SHALL remain resumable

#### Scenario: Resume a run

- **WHEN** the user resumes a paused run
- **THEN** the agent SHALL continue from its recorded state in the same active tab

#### Scenario: Stop a run

- **WHEN** the user stops a run
- **THEN** the agent SHALL stop taking actions
- **AND** the run SHALL be marked as stopped

#### Scenario: Take over

- **WHEN** the user requests takeover or directly interacts with the AI-controlled page
- **THEN** the agent SHALL pause
- **AND** the user SHALL be able to interact with the same page tab without the agent acting

### Requirement: Authentication interruption

The agent SHALL pause when it encounters a sign-in wall or verification challenge and SHALL wait for the user to complete authentication in the same active tab.

#### Scenario: Sign-in required

- **WHEN** the agent detects a sign-in wall or verification challenge
- **THEN** it SHALL pause and request user takeover in the copilot chat
- **AND** it SHALL NOT attempt to bypass the challenge
- **AND** the active page tab SHALL remain available for user interaction
