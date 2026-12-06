## Context

Copilot runs through `PiAgentHost`, which receives an app-owned `systemPrompt` and an explicit tool manifest per run. Today the prompt is composed from immutable safety rules, product identity, an optional personality, an optional `AGENTS.md` block (untrusted, first 8 KiB), and the user request ([prompt.ts](file:///Users/wuchu/Downloads/projecs/chrome-history-recorder/packages/desktop/src/agent/pi/prompt.ts)). The workspace is a profile-scoped directory with `realpath` containment, `list_dir`, and `read_file` ([workspace.ts](file:///Users/wuchu/Downloads/projecs/chrome-history-recorder/packages/desktop/src/agent/workspace.ts)).

Pi's SDK ships an Agent Skills loader, but it is disabled (`noSkills: true` in `agent-worker.mjs`), scans `agentDir/skills` and `.pi/skills`, and its prompt text tells the model to use a tool named `read`, which does not exist here. The Pi SDK is only imported by the worker process; the main process does not bundle it.

## Goals / Non-Goals

**Goals:**

- Let users author reusable skills as Agent Skills–compatible `SKILL.md` files inside the AI workspace.
- Index skills in the Copilot prompt and let the model load a matching skill body through the existing `read_file` tool.
- Preserve the read-only, code-enforced tool policy: skills are instructions, never capability grants.
- Keep capture agent runs unchanged.
- Keep this phase file-driven with no new dependencies or UI.

**Non-Goals:**

- Skill editor or any settings UI (a read-only listing card is deferred).
- Explicit invocation syntax (`/skill`, composer picker).
- Scheduled/hook tasks, task definitions, or run history (next change).
- Write tools (tagging, renaming, file writes).
- Using Pi's native skill loader or changing Pi worker initialization.

## Decisions

### Own loader in the desktop main process

Implement `loadWorkspaceSkills(root)` in `packages/desktop/src/agent/` and call it from the Copilot run preparation path.

Alternatives: enable Pi's `noSkills` loader and pass `skillPaths`. Rejected because the SDK is only bundled in the worker, its prompt text targets a `read` tool we do not expose, and its default directories are outside the user workspace. An app-owned loader keeps the prompt, trust framing, and limits in code we already test.

### Workspace layout and frontmatter

```
<ai-workspace>/skills/
├── weekly-digest/SKILL.md     # directory form
└── quick-note.md              # root file form
```

- Scan one level: a directory containing `SKILL.md` is a skill root (do not recurse further); a direct `.md` file in `skills/` is also a skill.
- Skip dot entries and `node_modules`; resolve symlinks and reject any target outside the workspace realpath.
- Frontmatter is a leading `---` block parsed by a small in-repo parser supporting single-line `name:` and `description:` scalars (quoted or plain). Multi-line YAML values are not supported in this phase.
- `name` must match `^[a-z0-9]+(-[a-z0-9]+)*$`, ≤64 chars; `description` is required, ≤1024 chars; body ≤32 KiB; at most 50 skills; aggregate index text capped at 16 KiB (skills beyond the cap are omitted with a diagnostic).
- Invalid skills are skipped with structured diagnostics; a bad skill never fails the chat run.

A dedicated parser avoids adding `yaml` as a runtime dependency. Skill frontmatter is intentionally a tiny subset.

### Index-only prompt, body loaded on demand

The prompt gains an `<available_skills>` block listing name, description, and workspace-relative location, plus one instruction line: read the skill file with `read_file` when the request matches its description. Bodies are not injected automatically, so prompt size stays bounded and the model loads only what it needs. The existing `read_file` cap and workspace jail still apply.

### Precedence and trust model

Fixed order: immutable safety/tool rules → product identity → personality → skills index → workspace `AGENTS.md` context → user request/conversation.

Skills are user-authored instructions, so the assistant may follow their procedures. They cannot add tools, change permission modes, or relax the read-only browser/media rules: those constraints live in the immutable prompt block and the tool guard, not in text the model can rewrite. `AGENTS.md` and all other workspace files remain untrusted reference material.

### Per-run scan

Scan on every Copilot run preparation rather than caching. With the count/size caps the scan is cheap, and edits to skill files take effect on the next message without an invalidation channel. Capture agent runs never call the loader.

## Risks / Trade-offs

- [Downloaded or copied skill contains malicious instructions] → Safety clauses stay first and immutable; the tool guard rejects unregistered or state-changing tools regardless of prompt text.
- [Prompt bloat from many long descriptions] → Per-skill caps, 50-skill cap, and a 16 KiB aggregate index cap.
- [Minimal frontmatter parser rejects valid YAML] → Document the supported subset; invalid skills are skipped with diagnostics, never fatal; a later phase can adopt a full parser.
- [Model ignores a relevant skill or triggers the wrong one] → Description quality is user-authored; index instructions explicitly mention when to load; explicit invocation is a later enhancement.
- [Workspace absent or unreadable] → Skills are simply empty; chat continues unchanged.

## Migration Plan

No data migration. The feature is inert until a `skills/` directory exists. Rollback is removing the loader call and prompt block; no persisted state is introduced.

## Open Questions

- Read-only skills listing card in the AI settings tab (name/description/path/errors) — deferred to the next change or a follow-up.
- Explicit skill invocation (`/skill` or composer picker) — after the task runner defines task-bound skills.
- Whether later phases reuse this loader for scheduled tasks or extend the format with input schemas.
