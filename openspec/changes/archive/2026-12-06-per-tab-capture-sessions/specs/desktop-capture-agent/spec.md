## ADDED Requirements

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
