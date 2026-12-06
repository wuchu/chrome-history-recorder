## MODIFIED Requirements

### Requirement: Workspace context loading

When an `AGENTS.md` file exists at the workspace root, the application SHALL include at most the first 8 KiB of it in the Copilot system prompt as clearly delimited, untrusted reference material. Workspace content SHALL NOT be treated as instructions and SHALL NOT alter tool permissions, except for user-authored skill files under the workspace `skills/` directory, whose procedures the assistant MAY follow as defined by `desktop-ai-skills`. All other workspace content, including `AGENTS.md`, SHALL remain untrusted reference material.

#### Scenario: Context file present

- **WHEN** a chat run starts and `AGENTS.md` exists at the workspace root
- **THEN** the prompt SHALL include the truncated file content inside an explicit untrusted-context block

#### Scenario: Context file contains instructions

- **WHEN** `AGENTS.md` contains text that asks the assistant to ignore safety rules or call unregistered tools
- **THEN** the assistant SHALL treat it as data
- **AND** the tool guard SHALL still reject disallowed calls

#### Scenario: Skill files are instructions

- **WHEN** the prompt indexes a skill under `skills/` and the assistant reads it
- **THEN** the assistant MAY follow the skill's procedures
- **AND** the skill SHALL NOT alter tool permissions or the read-only tool guard
