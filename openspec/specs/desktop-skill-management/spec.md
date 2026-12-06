# desktop-skill-management Specification

## Purpose
TBD - created by archiving change add-ai-settings-hub. Update Purpose after archive.
## Requirements
### Requirement: Skill catalog surface

The 设置 › AI › 技能 pane SHALL list every skill discovered in the AI workspace with its name, description, source kind (folder `SKILL.md` or flat `.md` file), body size, and enabled state. Loader diagnostics SHALL be shown alongside the list with the workspace-relative path and reason, rather than being silently discarded. When no AI workspace is available, the pane SHALL show an unavailable hint and SHALL disable import and delete actions.

#### Scenario: List discovered skills

- **WHEN** the user opens 设置 › AI › 技能 while the workspace contains two valid skills
- **THEN** both skills SHALL be listed with name, description, source kind, and size
- **AND** each row SHALL show its current enabled state

#### Scenario: Diagnostics are visible

- **WHEN** a skill file is skipped because of missing frontmatter, an invalid name, an oversized body, or a duplicate name
- **THEN** the pane SHALL show a diagnostic entry with the relative path and the reason
- **AND** the valid skills SHALL still be listed

#### Scenario: Workspace unavailable

- **WHEN** the configured AI workspace cannot be resolved
- **THEN** the pane SHALL state that skills are unavailable
- **AND** import and delete actions SHALL be disabled

### Requirement: Skill enable state

The application SHALL persist disabled skill names in the profile-scoped application preferences as `disabledSkills`. Absent or invalid state SHALL load as all skills enabled. Before any Copilot or automation run builds its skills index, disabled names SHALL be filtered out; capture runs SHALL continue to receive no skills. Toggling a skill SHALL persist the set and update the catalog without restarting.

#### Scenario: Disable a skill

- **WHEN** the user turns off a listed skill
- **THEN** its name SHALL be added to `disabledSkills`
- **AND** the next Copilot run SHALL NOT include it in the skills index

#### Scenario: Re-enable a skill

- **WHEN** the user turns a disabled skill back on
- **THEN** its name SHALL be removed from `disabledSkills`
- **AND** subsequent runs SHALL index it again

#### Scenario: Restart restores state

- **WHEN** the application restarts with persisted disabled skills
- **THEN** the pane SHALL render them as disabled
- **AND** run filtering SHALL still exclude them

#### Scenario: Capture runs are unaffected

- **WHEN** a capture agent run starts
- **THEN** it SHALL receive no skills index regardless of skill enable state

### Requirement: Skill import

The pane SHALL import skills from one or more `.md` files or from a directory containing `SKILL.md`. The main process SHALL read sources, validate them before writing, and copy them into the workspace `skills/` directory:

- a directory source SHALL be written as `skills/<name>/SKILL.md`;
- a chosen file named `SKILL.md` SHALL be treated as a folder skill;
- any other `.md` file SHALL be written as `skills/<name>.md`.

Validation SHALL require parseable frontmatter with a valid lowercase-hyphenated `name`, a non-empty `description` of at most 1024 characters, and a body of at most 32 KiB. Sources that are not UTF-8 text, contain NUL bytes, exceed 1 MiB, or exceed a batch of 100 files SHALL be skipped with a diagnostic. Writes SHALL stay inside the canonical workspace, be rejected on symlink escapes, and use a temp-write plus rename. Existing destinations SHALL be skipped by default; when the user enables overwrite, the skill root SHALL be replaced explicitly.

#### Scenario: Import flat markdown files

- **WHEN** the user imports two valid `.md` files with distinct names
- **THEN** both SHALL be written under `skills/` as flat files
- **AND** the catalog SHALL list them immediately

#### Scenario: Import a skill folder

- **WHEN** the user imports a directory whose root contains `SKILL.md` with a valid name
- **THEN** the file SHALL be written to `skills/<name>/SKILL.md`

#### Scenario: Invalid source is skipped

- **WHEN** a source lacks a name or description, uses an invalid name, or exceeds a size cap
- **THEN** no file SHALL be written for that source
- **AND** the import result SHALL report the skip reason

#### Scenario: Name conflict

- **WHEN** an imported skill would overwrite an existing skill and overwrite is off
- **THEN** the existing skill SHALL be left unchanged
- **AND** the result SHALL report a conflict
- **WHEN** overwrite is on
- **THEN** the existing skill root SHALL be replaced atomically

#### Scenario: Path escape is rejected

- **WHEN** a source name or symlink would resolve outside the workspace `skills/` directory
- **THEN** the import SHALL be rejected for that source
- **AND** nothing outside the workspace SHALL be written

#### Scenario: Non-text source

- **WHEN** a source contains NUL bytes or cannot be decoded as UTF-8
- **THEN** it SHALL be skipped with a diagnostic

### Requirement: Skill removal

The pane SHALL delete a skill after an explicit confirmation. Removal SHALL accept only workspace-relative paths reported by the catalog that begin with `skills/`, resolve inside the canonical workspace, and SHALL unlink a flat file or remove a skill directory without following the final symlink. Paths outside `skills/` SHALL be rejected.

#### Scenario: Delete a skill

- **WHEN** the user confirms deletion of a listed skill
- **THEN** its file or directory SHALL be removed from `skills/`
- **AND** the catalog SHALL refresh without that skill

#### Scenario: Reject outside paths

- **WHEN** a removal request names a path outside the workspace `skills/` directory
- **THEN** the request SHALL fail
- **AND** no file SHALL be deleted

### Requirement: Skill management safety

Skill listing, import, removal, and enable state SHALL NOT change the registered tool surface, tool policy, permission modes, or approval requirements. Skill text SHALL NOT grant capabilities; the tool guard SHALL remain authoritative.

#### Scenario: Import does not grant tools

- **WHEN** an imported skill body asks the assistant to use an unregistered or disallowed tool
- **THEN** the tool guard SHALL still reject the call
- **AND** the registered tool surface SHALL be unchanged

