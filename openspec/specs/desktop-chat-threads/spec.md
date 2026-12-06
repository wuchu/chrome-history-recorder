# desktop-chat-threads Specification

## Purpose
TBD - created by archiving change add-chat-sidecar-shell. Update Purpose after archive.
## Requirements
### Requirement: Persistent conversation threads

The application SHALL persist conversations as threads with a stable identifier, title, creation time, last-updated time, and pinned flag. Messages and turns SHALL belong to exactly one thread. The active thread identifier SHALL persist across restarts.

#### Scenario: Thread record

- **WHEN** a conversation is created or updated
- **THEN** the application SHALL persist its identifier, title, creation time, last-updated time, and pinned flag
- **AND** updating a thread's messages or turns SHALL update its last-updated time

#### Scenario: Active thread restore

- **WHEN** the application restarts
- **THEN** the most recently active thread SHALL be restored
- **AND** its messages, turns, and tool activity SHALL be readable

### Requirement: Thread listing and recency grouping

The application SHALL list threads ordered with pinned threads first and then by last-updated time descending. Non-pinned threads SHALL be grouped as 今天, 昨天, 7 天, and 更早 using local calendar day boundaries: today is the current local day, yesterday is the previous local day, 7 天 covers the two to seven days before today, and 更早 is anything older. Pinned threads SHALL appear under 置顶 and SHALL NOT be duplicated in the recency groups.

#### Scenario: Ordering

- **WHEN** the thread list is requested
- **THEN** pinned threads SHALL come first, ordered by last-updated time descending
- **AND** non-pinned threads SHALL follow, ordered by last-updated time descending

#### Scenario: Grouping boundaries

- **WHEN** a non-pinned thread was last updated today
- **THEN** it SHALL appear under 今天
- **WHEN** it was last updated yesterday
- **THEN** it SHALL appear under 昨天
- **WHEN** it was last updated between two and seven days ago
- **THEN** it SHALL appear under 7 天
- **WHEN** it was last updated more than seven days ago
- **THEN** it SHALL appear under 更早

#### Scenario: Pinned exclusion

- **WHEN** a thread is pinned
- **THEN** it SHALL appear only under 置顶
- **AND** it SHALL NOT appear in a recency group

#### Scenario: Empty groups omitted

- **WHEN** a recency group has no threads
- **THEN** its heading SHALL NOT be rendered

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

### Requirement: Rename and pin threads

The application SHALL allow the user to rename a thread and to pin or unpin it. A thread without an explicit title SHALL take its title from its first user message, truncated to a single line. Renaming and pinning SHALL persist.

#### Scenario: Automatic title

- **WHEN** the first user message is added to an untitled thread
- **THEN** the thread title SHALL be derived from that message on a single line
- **AND** it SHALL be persisted

#### Scenario: Rename

- **WHEN** the user renames a thread
- **THEN** the new title SHALL be persisted
- **AND** the chat header and history drawer SHALL show it

#### Scenario: Pin and unpin

- **WHEN** the user pins a thread
- **THEN** it SHALL move under 置顶
- **WHEN** the user unpins it
- **THEN** it SHALL return to its recency group
- **AND** the change SHALL persist across restarts

### Requirement: Thread-scoped snapshots

The Copilot state snapshot SHALL describe exactly one active thread and SHALL include that thread's messages, turns, tool activity, queue count, and run status. State broadcasts SHALL identify the active thread so a renderer can ignore updates for a thread it is not showing.

#### Scenario: Snapshot scope

- **WHEN** a chat renderer requests state
- **THEN** the response SHALL contain the active thread and only that thread's messages and turns
- **AND** it SHALL include the thread list summary needed by the history drawer

#### Scenario: Stale update

- **WHEN** a state broadcast refers to a thread that is no longer active
- **THEN** the renderer SHALL NOT replace the currently displayed conversation with it
- **AND** it SHALL update the thread list summary

