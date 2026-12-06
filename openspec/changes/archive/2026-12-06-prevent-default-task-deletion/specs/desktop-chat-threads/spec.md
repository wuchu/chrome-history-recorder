## MODIFIED Requirements

### Requirement: Create and switch threads

The application SHALL create a new empty thread on demand, make it active, and abandon a thread with no messages when the user creates another new conversation, except that a thread bound to a seeded default automation task SHALL NOT be abandoned or deleted. Switching threads SHALL load that thread's messages, turns, tool activity, and status.

#### Scenario: Create a thread

- **WHEN** the user creates a new conversation
- **THEN** a new thread SHALL be persisted with an initial title
- **AND** it SHALL become the active thread
- **AND** the chat SHALL show the empty state

#### Scenario: Switch threads

- **WHEN** the user selects an existing thread
- **THEN** the active thread SHALL change
- **AND** the chat SHALL show that thread's messages, turns, and tool activity
- **AND** subsequent messages SHALL be appended to that thread

#### Scenario: Active turn isolation

- **WHEN** a turn is running in one thread
- **THEN** switching threads SHALL NOT move or duplicate that turn
- **AND** sending in another thread SHALL follow the existing queue behavior for blocking runs

#### Scenario: Protected task thread is kept

- **WHEN** the user starts a new conversation while the active thread is empty and bound to a seeded default automation task
- **THEN** the bound thread SHALL remain persisted
- **AND** the new conversation SHALL become the active thread
