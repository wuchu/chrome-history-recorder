## MODIFIED Requirements

### Requirement: Permission-mode enforcement

The application SHALL enforce the selected permission mode on every tool call of a chat run: `auto` allows the read-only tool set without asking and refuses tools outside it, `ask` requests approval before each tool call except progress reporting, and `full` allows every registered preset tool without asking. The tool guard SHALL admit the full registered preset surface and SHALL reject any tool that is disabled in the catalog. The mode SHALL be read at gate time so a change applies to subsequent calls.

#### Scenario: Auto mode

- **WHEN** the mode is `auto` and the agent calls a tool in the read-only tool set
- **THEN** the call SHALL proceed without an approval request
- **WHEN** the agent calls a registered write tool
- **THEN** the call SHALL be refused without an approval request

#### Scenario: Ask mode

- **WHEN** the mode is `ask` and the agent calls a tool other than progress reporting
- **THEN** an approval request SHALL be raised before the tool executes

#### Scenario: Ask mode progress reporting

- **WHEN** the mode is `ask` and the agent reports progress through the step-reporting tool
- **THEN** the call SHALL proceed without an approval request

#### Scenario: Full mode

- **WHEN** the mode is `full` and the tool is enabled
- **THEN** the call SHALL proceed without an approval request

#### Scenario: Disabled tool

- **WHEN** the agent calls a preset tool that is disabled in the catalog
- **THEN** the tool guard SHALL reject the call before the permission-mode check
- **AND** no approval request SHALL be raised

#### Scenario: Policy still applies

- **WHEN** a tool call violates the domain policy or targets a name outside the registered preset surface in any mode
- **THEN** the tool guard SHALL reject it before the permission-mode check

#### Scenario: Mode change during a run

- **WHEN** the user changes the permission mode while a run is active
- **THEN** the new mode SHALL apply to later tool calls in that run
