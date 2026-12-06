# desktop-capture-agent Specification

## Purpose
TBD - created by archiving change add-capture-browser. Update Purpose after archive.
## Requirements
### Requirement: Autonomous capture loop

The application SHALL run an agent that, given a capture goal, plans and performs browsing actions, observes pages and network traffic, decides what to save, and ingests selected media without requiring step-by-step user input.

#### Scenario: Start an agent run
- **WHEN** the user starts an agent run with a goal and a target site
- **THEN** the agent SHALL create a run record
- **AND** it SHALL begin navigating and observing the target pages

#### Scenario: No candidates on a page
- **WHEN** a visited page yields no eligible media
- **THEN** the agent SHALL continue according to its plan until a run limit or completion condition is reached

### Requirement: AI capture decisions with reasons

The agent SHALL decide whether to save each candidate using configurable heuristics and, when available, the local Ollama vision model, and SHALL record a reason for every save or skip decision.

#### Scenario: Save a candidate
- **WHEN** the agent judges a candidate as relevant to the goal
- **THEN** it SHALL ingest the candidate
- **AND** it SHALL record the decision reason and confidence

#### Scenario: Skip a candidate
- **WHEN** the agent judges a candidate as irrelevant, duplicate, or ineligible
- **THEN** it SHALL skip the candidate
- **AND** it SHALL record the reason

#### Scenario: Ollama unavailable
- **WHEN** Ollama is not reachable
- **THEN** the agent SHALL fall back to rule-based decisions
- **AND** it SHALL surface that the AI decision layer is degraded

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

- **WHEN** the active destination is 媒体库 or 设置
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

### Requirement: Read-only safety

The agent SHALL perform only read-only capture actions — navigation, scrolling, waiting, observation, and saving — and SHALL NOT perform state-changing actions on sites.

#### Scenario: State-changing action opportunity
- **WHEN** a page action would like, follow, comment, publish, purchase, or delete
- **THEN** the agent SHALL NOT perform it

#### Scenario: Rate limiting
- **WHEN** the agent acts on a site
- **THEN** it SHALL respect configured per-domain pacing limits

#### Scenario: Domain policy
- **WHEN** a target domain is excluded by configuration
- **THEN** the agent SHALL NOT navigate to or capture from it

### Requirement: Run limits and concurrency

The application SHALL enforce a single active agent run by default and SHALL bound each run by step and duration limits.

#### Scenario: Start a second run
- **WHEN** a run is active and the user starts another run
- **THEN** the application SHALL require the active run to be stopped or paused first

#### Scenario: Run limit reached
- **WHEN** a run reaches its step or duration limit
- **THEN** the agent SHALL pause or stop and report the limit

### Requirement: Failure handling

The agent SHALL handle navigation failures, repeated candidate failures, and runtime errors with bounded retries and SHALL record the terminal reason.

#### Scenario: Repeated page failure
- **WHEN** the same page fails repeatedly within a run
- **THEN** the agent SHALL stop retrying that page and record the reason

#### Scenario: Unrecoverable error
- **WHEN** the agent encounters an unrecoverable error
- **THEN** it SHALL stop the run
- **AND** it SHALL surface the error in the run record and application UI

### Requirement: Agent navigation preserves capture sessions

Agent browsing SHALL NOT start, stop, or retarget a user capture session except by closing the captured tab.

#### Scenario: Agent activates another tab

- **WHEN** an agent activates a tab while other tabs are capturing
- **THEN** every existing capture session SHALL continue in its owning tab
- **AND** the agent SHALL NOT end a session because the active tab changed

#### Scenario: Agent shares a captured view

- **WHEN** an agent observes or automates a view that already has an active capture session
- **THEN** the agent SHALL reuse that view's debugger session
- **AND** the capture SHALL continue without a second attach

#### Scenario: Agent closes a captured tab

- **WHEN** an agent closes a tab that owns an active capture session
- **THEN** only that tab's session SHALL end
- **AND** other tabs' sessions SHALL remain active

#### Scenario: Agent one-shot actions do not manage sessions

- **WHEN** an agent scans or saves candidates for a tab
- **THEN** it SHALL use the one-shot path
- **AND** it SHALL NOT create, stop, or reset a capture session

