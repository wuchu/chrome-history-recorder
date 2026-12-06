## Why

Copilot's behavior is fixed by code: personality and `AGENTS.md` context are the only user-extensible inputs, and neither can carry reusable multi-step procedures. Users want to define their own skills (Agent Skills–compatible `SKILL.md` files) in the AI workspace so the assistant can follow personal workflows without code changes. This is also the foundation for the later scheduled/hook task runner, where each task's content is a user-defined skill.

## What Changes

- Discover Agent Skills–compatible skill files under the AI workspace: `skills/<name>/SKILL.md` and root-level `skills/*.md`, with YAML frontmatter (`name`, `description`).
- Validate and normalize skills: lowercase hyphenated names (≤64 chars, unique), required description (≤1024 chars), body cap (32 KiB), skill-count cap (50); invalid skills are skipped with diagnostics instead of failing the run.
- Add an `<available_skills>` index (name, description, workspace-relative location) to the Copilot system prompt so the model can decide when a skill matches and load its body with the existing `read_file` tool.
- Define prompt precedence: immutable safety/tool rules, product identity, personality, skills index, workspace `AGENTS.md` context, then the user request. Skill text can never grant tools, change permission modes, or override safety rules.
- Apply skills only to Copilot chat runs; capture agent runs keep their current prompt and tools.
- Keep this phase file-driven and read-only: no skill editor, no new IPC/UI surface, no new runtime dependencies.

## Capabilities

### New Capabilities

- `desktop-ai-skills`: Skill file discovery, validation, prompt indexing, loading through the workspace tools, and precedence/safety rules for Copilot runs.

### Modified Capabilities

- `desktop-agent-workspace`: Workspace content is no longer uniformly untrusted reference material; user-authored `skills/` files are instructions, while all other workspace content (including `AGENTS.md`) stays untrusted.
- `desktop-chat-personality`: The fixed Copilot prompt order now includes the skills index between personality and workspace/user context.

## Impact

- New loader module under `packages/desktop/src/agent/` (skill scanning and validation) reusing the workspace path-containment rules.
- Prompt assembly in `packages/desktop/src/agent/pi/prompt.ts` and per-run resolution in `packages/desktop/src/main.ts`.
- Tests in `packages/desktop/test/` for parsing, limits, path safety, prompt ordering, and capture-run isolation.
- No renderer, IPC, config schema, database, or packaging changes.
