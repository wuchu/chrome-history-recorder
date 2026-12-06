# desktop-agent-workspace Specification

## Purpose
TBD - created by archiving change add-ai-chat-configuration. Update Purpose after archive.
## Requirements
### Requirement: Configurable read-only workspace

The application SHALL provide a configurable working directory for AI chat context. The setting SHALL accept an absolute directory path, SHALL persist across restarts, and SHALL resolve a default path when unset. The default SHALL be profile-scoped so that development, test, and production do not share a workspace. A missing directory SHALL be created with owner-only permissions when first used.

#### Scenario: Default path

- **WHEN** no working directory is configured and a chat run starts
- **THEN** the application SHALL use the profile's default AI workspace path
- **AND** it SHALL create the directory if it does not exist

#### Scenario: Configure a path

- **WHEN** the user saves an existing absolute directory as the working directory
- **THEN** subsequent chat runs SHALL use it for workspace tools and context loading

#### Scenario: Invalid path

- **WHEN** the configured path is relative, does not exist, or is not a directory
- **THEN** the application SHALL report a readable error
- **AND** it SHALL NOT silently substitute a different directory

### Requirement: Read-only workspace tools

Copilot chat runs SHALL have access to `list_dir` and `read_file` tools scoped to the workspace. `list_dir` SHALL return at most 200 entries for one level. `read_file` SHALL read text content only, SHALL truncate at 256 KiB with a visible marker, and SHALL reject binary content. The read tools SHALL NOT create, modify, move, or delete files, and SHALL NOT execute commands.

#### Scenario: List a directory

- **WHEN** the assistant calls `list_dir` with no path or a path inside the workspace
- **THEN** it SHALL receive the entry names, types, and sizes within the cap
- **AND** the call SHALL fail with a structured error when the path escapes the workspace

#### Scenario: Read a file

- **WHEN** the assistant calls `read_file` for a text file inside the workspace
- **THEN** it SHALL receive the content, truncated at the cap when larger
- **AND** a binary file SHALL be rejected with a structured error

#### Scenario: Read tools do not modify files

- **WHEN** the assistant invokes `list_dir` or `read_file`
- **THEN** no file content or directory entry SHALL change

### Requirement: Workspace path containment

Every workspace tool call SHALL resolve the canonical target path and SHALL require it to equal the workspace root or be contained within it. Symbolic links that resolve outside the workspace, `..` traversal, and absolute paths outside the root SHALL be rejected. For targets that do not exist yet, the canonical parent SHALL be resolved and checked before the final path segment is joined.

#### Scenario: Symlink escape

- **WHEN** a file inside the workspace is a symlink whose canonical target is outside the workspace
- **THEN** reading it SHALL be rejected
- **AND** writing through it SHALL be rejected

#### Scenario: Traversal attempt

- **WHEN** a tool path uses `..` to reach outside the workspace
- **THEN** the call SHALL be rejected before any file is read or written

#### Scenario: New file path

- **WHEN** a write targets a path that does not exist
- **THEN** the containment check SHALL use the canonical parent directory
- **AND** the call SHALL be rejected when the parent is outside the workspace or missing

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

### Requirement: Workspace tool permissions

Workspace tools SHALL be available only to Copilot runs. In `auto` mode the read tools SHALL run without approval and the write tools SHALL be refused. In `ask` mode every workspace tool SHALL require approval except step reporting. In `full` mode all workspace tools SHALL run without approval. Automation runs SHALL receive only `list_dir` and `read_file`. The tool guard SHALL reject workspace tools from capture agent runs and any workspace tool that is currently disabled.

#### Scenario: Auto mode

- **WHEN** the permission mode is `auto` and the assistant calls `read_file`
- **THEN** the call SHALL proceed without an approval request
- **AND** a call to `write_file` SHALL be refused

#### Scenario: Ask mode

- **WHEN** the permission mode is `ask` and the assistant calls `write_file` or `make_dir`
- **THEN** an approval request SHALL be raised before the call executes

#### Scenario: Automation run

- **WHEN** an automation run builds its tool list
- **THEN** it SHALL contain `list_dir` and `read_file`
- **AND** it SHALL NOT contain `write_file` or `make_dir`

#### Scenario: Disabled tool

- **WHEN** a workspace tool is disabled in the catalog
- **THEN** it SHALL be omitted from the run's tool list
- **AND** a direct call SHALL be rejected by the tool guard

#### Scenario: Capture agent

- **WHEN** a non-Copilot capture agent run attempts a workspace tool call
- **THEN** the tool guard SHALL reject it

### Requirement: Workspace failure handling

Workspace failures SHALL be reported to the assistant as structured tool errors and SHALL NOT crash the run or the chat renderer.

#### Scenario: Missing workspace at runtime

- **WHEN** the working directory is removed or becomes unreadable during a run
- **THEN** workspace tool calls SHALL fail with a readable error
- **AND** the chat run SHALL remain usable for non-workspace actions

#### Scenario: Oversized directory

- **WHEN** a directory listing exceeds the entry cap
- **THEN** the result SHALL be truncated and SHALL state that entries were omitted

### Requirement: Workspace write tools

Copilot runs SHALL have access to `write_file` and `make_dir` tools for the configured workspace. `write_file` SHALL accept a relative path and text content, SHALL cap content at 256 KiB, SHALL refuse to overwrite an existing file unless `overwrite` is explicitly true, and SHALL refuse to write over a directory. `make_dir` SHALL create one directory level and SHALL fail when the parent is missing or the target already exists. Both tools SHALL report the resulting workspace-relative path.

#### Scenario: Create a file

- **WHEN** the assistant calls `write_file` for a new path with text content
- **THEN** the file SHALL be created inside the workspace
- **AND** the result SHALL report the relative path and byte length

#### Scenario: Refuse to overwrite

- **WHEN** the assistant calls `write_file` for an existing path without `overwrite: true`
- **THEN** the call SHALL fail with a structured error
- **AND** the existing file SHALL remain unchanged

#### Scenario: Overwrite explicitly

- **WHEN** the assistant calls `write_file` for an existing file with `overwrite: true`
- **THEN** the file content SHALL be replaced
- **AND** the result SHALL report the new byte length

#### Scenario: Content cap

- **WHEN** the requested content exceeds 256 KiB
- **THEN** the call SHALL fail before touching the filesystem

#### Scenario: Create a directory

- **WHEN** the assistant calls `make_dir` for a new path whose parent exists
- **THEN** the directory SHALL be created with owner-only permissions
- **AND** a second call for the same path SHALL fail

#### Scenario: Binary or non-text content

- **WHEN** `write_file` content contains a NUL byte
- **THEN** the call SHALL fail with a structured error

