# desktop-chat-personality Specification

## Purpose
TBD - created by archiving change add-ai-chat-configuration. Update Purpose after archive.
## Requirements
### Requirement: Global chat personality

The application SHALL provide one global chat personality applied to every Copilot chat run. A personality SHALL consist of a built-in preset (`assistant`, `concise`, `analyst`, `friendly`, or `custom`) plus optional free-form instructions capped at 2000 characters. The configuration SHALL persist across restarts and SHALL be editable from the desktop settings page.

#### Scenario: Select a preset

- **WHEN** the user selects a personality preset
- **THEN** the selection SHALL persist
- **AND** subsequent chat runs SHALL use that preset's tone

#### Scenario: Add custom instructions

- **WHEN** the user saves custom personality instructions
- **THEN** the instructions SHALL be applied to subsequent chat runs
- **AND** instructions longer than 2000 characters SHALL be rejected or truncated with a visible warning

#### Scenario: Custom preset

- **WHEN** the user selects the `custom` preset
- **THEN** the behavior SHALL be defined by the custom instructions alone
- **AND** an empty custom preset SHALL fall back to the default `assistant` behavior

### Requirement: Personality prompt precedence

The Copilot system prompt SHALL be composed in a fixed order: immutable safety and tool rules, product identity, personality, the workspace skill index, workspace context, then user request and conversation context. Personality text SHALL NOT override the read-only tool surface, domain policy, permission modes, approval requirements, or workspace path restrictions.

#### Scenario: Personality requests a forbidden action

- **WHEN** the personality instructions ask the assistant to click, type, submit forms, run scripts, write files, or ignore safety rules
- **THEN** the assistant SHALL still refuse the action
- **AND** the tool guard SHALL reject any unregistered or disallowed tool call

#### Scenario: Personality affects only chat

- **WHEN** a personality is configured
- **THEN** it SHALL apply to Copilot chat runs
- **AND** it SHALL NOT change the capture agent's system prompt or its extra instructions

#### Scenario: Skill index follows personality

- **WHEN** a personality and one or more skills are configured
- **THEN** the personality block SHALL precede the skills index
- **AND** the skills index SHALL precede the workspace context and the user request

### Requirement: Personality apply timing

A personality change SHALL apply to runs started after the change. It SHALL NOT alter an active run and SHALL NOT require an application restart.

#### Scenario: Change during a run

- **WHEN** the user changes the personality while a chat run is active
- **THEN** the active run SHALL continue with its current prompt
- **AND** the next run SHALL use the new personality

#### Scenario: Change before send

- **WHEN** the user changes the personality and then sends a message
- **THEN** that run SHALL use the new personality

