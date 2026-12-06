# desktop-ai-skills Specification

## Purpose
TBD - created by archiving change add-ai-custom-skills. Update Purpose after archive.
## Requirements
### Requirement: Skill discovery in the AI workspace

When a Copilot run starts and an AI workspace is configured, the application SHALL scan the workspace `skills/` directory for Agent Skills–compatible files: a subdirectory containing `SKILL.md`, or a direct `.md` file in `skills/`. A directory with `SKILL.md` SHALL be treated as a skill root and SHALL NOT be recursed into further. Hidden entries and `node_modules` SHALL be skipped. Every candidate file SHALL resolve inside the workspace real path; symlinks escaping the workspace SHALL be rejected.

#### Scenario: Directory skill discovered

- **WHEN** `skills/weekly-digest/SKILL.md` exists and parses successfully
- **THEN** the skill SHALL be available to the Copilot run as `weekly-digest`

#### Scenario: Root file skill discovered

- **WHEN** `skills/quick-note.md` exists with valid frontmatter
- **THEN** the skill SHALL be available using its frontmatter name

#### Scenario: Workspace has no skills directory

- **WHEN** the workspace has no `skills/` directory or the workspace is unavailable
- **THEN** the run SHALL proceed with no skills and no skill prompt block

#### Scenario: Symlink escapes the workspace

- **WHEN** a skill entry resolves through a symlink to a path outside the workspace
- **THEN** that entry SHALL be ignored and the run SHALL continue

### Requirement: Skill validation and limits

The application SHALL validate each candidate skill and skip invalid entries with diagnostics instead of failing the run. `name` SHALL be required, unique across the scan, match lowercase letters, digits, and single hyphens, and be at most 64 characters. `description` SHALL be required and at most 1024 characters. The skill body SHALL be at most 32 KiB. At most 50 skills SHALL be indexed, and the generated skills index SHALL be at most 16 KiB; entries beyond either cap SHALL be omitted with a diagnostic.

#### Scenario: Missing or empty description

- **WHEN** a skill file has no `description` frontmatter
- **THEN** the skill SHALL be skipped with a diagnostic
- **AND** the chat run SHALL continue

#### Scenario: Invalid name

- **WHEN** a skill name is empty, contains uppercase characters, underscores, consecutive hyphens, or exceeds 64 characters
- **THEN** the skill SHALL be skipped with a diagnostic

#### Scenario: Duplicate names

- **WHEN** two discovered skills share a name
- **THEN** the first skill in scan order SHALL win
- **AND** the later skill SHALL be skipped with a diagnostic

#### Scenario: Oversized content

- **WHEN** a skill body exceeds 32 KiB, or the scan exceeds 50 skills, or the index text exceeds 16 KiB
- **THEN** the excess SHALL be omitted with a diagnostic
- **AND** the remaining skills SHALL still be indexed

### Requirement: Skill index in the Copilot prompt

The Copilot system prompt SHALL include an `<available_skills>` block listing each indexed skill's name, description, and workspace-relative file location, together with an instruction to load a matching skill with the `read_file` tool. The block SHALL appear after the personality block and before the workspace `AGENTS.md` context and the user request. Names and descriptions SHALL be XML-escaped. The block SHALL be omitted entirely when no skills are indexed. Skill bodies SHALL NOT be injected automatically.

#### Scenario: Index present

- **WHEN** one or more skills are discovered
- **THEN** the prompt SHALL contain `<available_skills>` with one entry per indexed skill
- **AND** the entries SHALL precede the workspace context block and the user request

#### Scenario: No skills

- **WHEN** no skills are discovered
- **THEN** the prompt SHALL contain no `<available_skills>` block
- **AND** the rest of the prompt SHALL be unchanged

#### Scenario: Markup in metadata

- **WHEN** a skill name or description contains `<`, `>`, or `&`
- **THEN** the index SHALL escape those characters

### Requirement: Skill loading and safety

The application SHALL let the Copilot model load an indexed skill body through the existing workspace `read_file` tool, subject to the workspace path containment rules. Skill text SHALL NOT add tools, change permission modes, bypass approval requirements, or relax the read-only browser, media, and shell prohibitions; the tool guard SHALL remain authoritative. Skills SHALL apply only to Copilot runs; capture agent runs SHALL receive neither the skill index nor skill files.

#### Scenario: Model follows a selected skill

- **WHEN** the model reads an indexed skill with `read_file`
- **THEN** the skill body SHALL be returned by the workspace tool
- **AND** the model MAY follow its procedures within the existing tool policy

#### Scenario: Skill requests forbidden capabilities

- **WHEN** a skill body asks the assistant to click, type, run shell commands, write files, or call an unregistered tool
- **THEN** the assistant SHALL still refuse
- **AND** the tool guard SHALL reject any unregistered or disallowed call

#### Scenario: Capture agent isolation

- **WHEN** a capture agent run starts
- **THEN** its system prompt SHALL NOT include the skills index
- **AND** its tool surface SHALL be unchanged

