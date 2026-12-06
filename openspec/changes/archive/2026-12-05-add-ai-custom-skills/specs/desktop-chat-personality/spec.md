## MODIFIED Requirements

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
