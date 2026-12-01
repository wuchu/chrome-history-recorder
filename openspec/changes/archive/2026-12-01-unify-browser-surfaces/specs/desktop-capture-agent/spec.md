## MODIFIED Requirements

### Requirement: Visible progress and persistence

The application SHALL expose agent and capture progress through the active page tab, the global copilot chat, a collapsible bottom Capture panel, and persisted run records that survive application restarts.

#### Scenario: Watch a run

- **WHEN** an agent run is active
- **THEN** the user SHALL see the operations in the affected page tab
- **AND** the copilot panel SHALL show the current turn, step, saved count, skipped count, and compact tool activity
- **AND** the bottom Capture panel, when expanded, SHALL show the active page's capture state and counters

#### Scenario: Default collapsed capture panel

- **WHEN** the application starts
- **THEN** the bottom Capture panel SHALL be collapsed by default
- **AND** the user SHALL be able to expand it through the global top-right toggle

#### Scenario: App tab active

- **WHEN** the active tab is an app tab
- **THEN** the bottom Capture panel SHALL show that no page is capturable
- **AND** capture shortcuts SHALL be disabled

#### Scenario: Inspect a decision

- **WHEN** the user expands a tool-activity row or run event
- **THEN** the application SHALL show the candidate, the AI decision, and the reason

#### Scenario: Restart during a run

- **WHEN** the application restarts while a run is paused or interrupted
- **THEN** the run record and completed steps SHALL remain available for review
- **AND** the run SHALL NOT silently resume without an explicit user action
