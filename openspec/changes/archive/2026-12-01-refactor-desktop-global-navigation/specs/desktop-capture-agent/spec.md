## MODIFIED Requirements

### Requirement: Visible progress and persistence

The application SHALL expose agent and capture progress through the active Home page tab, the global copilot chat, a bottom Capture panel that exists only within Home, and persisted run records that survive application restarts.

#### Scenario: Watch a run

- **WHEN** an agent run is active
- **THEN** the user SHALL see the operations in the affected page tab
- **AND** the global copilot panel SHALL show the current turn, step, saved count, skipped count, and compact tool activity
- **AND** the bottom Capture panel, when expanded while Home is active, SHALL show the active page's capture state and counters

#### Scenario: Default collapsed capture panel

- **WHEN** the application starts
- **THEN** the bottom Capture panel SHALL be collapsed by default
- **AND** the user SHALL be able to expand it from Home's toolbar toggle

#### Scenario: Non-Home destination active

- **WHEN** the active destination is 媒体库, 下载, or 设置
- **THEN** the bottom Capture panel SHALL be hidden
- **AND** there SHALL be no capturable page for that destination
- **AND** an in-flight capture or agent run SHALL continue in the background

#### Scenario: Inspect a decision

- **WHEN** the user expands a tool-activity row or run event
- **THEN** the application SHALL show the candidate, the AI decision, and the reason

#### Scenario: Restart during a run

- **WHEN** the application restarts while a run is paused or interrupted
- **THEN** the run record and completed steps SHALL remain available for review
- **AND** the run SHALL NOT silently resume without an explicit user action
