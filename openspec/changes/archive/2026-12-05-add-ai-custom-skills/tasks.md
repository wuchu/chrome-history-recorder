## 1. Skill loader

- [x] 1.1 Add `packages/desktop/src/agent/skills.ts` with skill types, a minimal frontmatter parser for single-line `name`/`description` values, and an Agent Skills name validator.
- [x] 1.2 Implement workspace scanning for `skills/<dir>/SKILL.md` and `skills/*.md` with realpath containment, hidden/`node_modules` skipping, duplicate-name handling, and diagnostics for invalid entries.
- [x] 1.3 Enforce limits (name 64, description 1024, body 32 KiB, 50 skills, 16 KiB index) and return index-ready records without reading bodies into the prompt.
- [x] 1.4 Add `packages/desktop/test/agent-skills.test.ts` covering directory/root discovery, missing workspace, invalid metadata, duplicates, oversized content, caps, and symlink escapes.

## 2. Prompt index

- [x] 2.1 Extend `buildCopilotPrompt` with an optional skills index rendered as `<available_skills>` entries (name, description, relative location) after personality and before workspace context.
- [x] 2.2 XML-escape skill metadata, omit the block when empty, and update `COPILOT_SYSTEM_PROMPT` to describe user-authored skills versus untrusted workspace content.
- [x] 2.3 Extend prompt tests to assert block ordering, escaping, empty behavior, and that safety clauses remain first and cannot be removed by skill text.

## 3. Run wiring

- [x] 3.1 In `packages/desktop/src/main.ts`, load workspace skills during Copilot run preparation and pass the index to `buildCopilotPrompt`; keep capture runs on `buildCaptureAgentPrompt` with no skills.
- [x] 3.2 Add or extend tests asserting capture runs receive no skills index and workspace-tool access remains unchanged.

## 4. Verification

- [x] 4.1 Run desktop `tsc --noEmit`, `pnpm exec vitest run packages/desktop`, `pnpm lint`, and `pnpm format:check`; fix regressions.
- [x] 4.2 Manually verify in `pnpm dev`: create `skills/<name>/SKILL.md` in the AI workspace, confirm the index appears for a matching request, the model reads the skill with `read_file`, and a capture run is unaffected.
