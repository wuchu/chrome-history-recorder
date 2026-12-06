## Context

设置 already uses an in-section tab bar (`SettingsTabs`, five tabs: 通用, AI, 捕获, 存储与数据, 诊断). The AI pane renders four cards eagerly: AI 提供商 (`AiChatSettingsCard`), 聊天人格, AI 工作目录, and Ollama 设置. The tool catalog landed as a provisional rail destination (`packages/ui/pages/tools.html` + `sections/tools/ToolsPage.tsx`) backed by `toolsList` / `toolsUpdate` IPC; its durable backend is owned by `add-tool-catalog` and should survive, while its UI placement moves here.

Skills already exist as a loader: `packages/desktop/src/agent/skills.ts` scans `<workspace>/skills/` for `SKILL.md` folders or flat `.md` files on every Copilot/automation run, validates names, descriptions, body size, count, and index size, and returns `{ skills, diagnostics }`. The prompt index is built by `formatSkillsIndex` and injected by `buildCopilotPrompt`. Diagnostics are currently discarded, and there is no write path, so skills are invisible and hand-managed.

Preferences (`app-preferences.json`) are profile-scoped and already carry `disabledTools`; the same persistence pattern works for skills.

## Goals / Non-Goals

**Goals:**

- One AI settings surface with five sub-tabs and a stable mapping: 提供商, 助手, 工具, 技能, Ollama 视觉.
- Tool catalog switches live in 设置 › AI › 工具; the rail returns to its six destinations.
- Skills can be listed, diagnosed, enabled/disabled, deleted, and imported from `.md` files or a `SKILL.md` folder.
- Skill writes stay inside the canonical workspace, are validated before touching disk, and never silently overwrite.
- Disabled skills disappear from the prompt index without restarting.

**Non-Goals:**

- Zip/URL/git import, a skill marketplace, or multi-skill dependency resolution.
- Editing skill bodies in the app (viewing/importing only in this change).
- Per-skill scoping beyond enabled/disabled (no per-thread skill lists).
- Changes to tool manifests, tool policy, media classification, or Keychain storage.
- Reworking the top-level settings tabs (通用/捕获/存储与数据/诊断).

## Decisions

### AI sub-tabs and card mapping

The AI pane gets an inner Ant Design `Tabs` with five keys: `providers`, `assistant`, `tools`, `skills`, `ollama-visual`, defaulting to `providers`. Mapping:

| Sub-tab | Contents |
| --- | --- |
| 提供商 | `AiChatSettingsCard` provider list, add/edit modal, default/test/delete actions |
| 助手 | 聊天人格 card (preset + custom instructions) and AI 工作目录 card (path, picker, AGENTS.md hint) |
| 工具 | tool catalog: summary card, one card per category, switches, 全部启用 |
| 技能 | new skill catalog, diagnostics, import, delete, per-skill switch |
| Ollama 视觉 | existing Ollama status/endpoint/model/language/concurrency cards |

Inner tabs keep `destroyInactiveTabPane` off (default) so drafts survive switches, mirroring the outer tab behavior. Test identifiers: `ai-subtabs`, `ai-subtab-<key>`, `ai-subpane-<key>`.

### Rail returns to six destinations

Remove the provisional tool page plumbing introduced while `add-tool-catalog` was in flight:

- `SectionId` drops `'tools'`; `SECTION_DEFINITIONS` drops its entry and restores the automations/settings order.
- `Shell` drops the 工具 nav item and title; the Cmd-number map returns to `1..5` → home/library/tags/tasks/automations.
- Delete `packages/ui/pages/tools.html`, its Vite input, `sections/tools/main.tsx`, and page-level tests. The reusable catalog UI moves into the AI 工具 pane without the `ConsolePage` wrapper.
- `desktop-global-navigation` needs no spec delta: its archived requirement already lists six destinations.

### Skill catalog IPC

Add contract types and channels:

- `skillsList: 'desktop:skills-list'` → `{ ok: true, catalog: SkillCatalog }` where `SkillCatalog = { root: string | null, skills: SkillCatalogEntry[], diagnostics: WorkspaceSkillDiagnostic[] }`; `SkillCatalogEntry = { name, description, path, source, bodyBytes, enabled }`.
- `skillsUpdate: 'desktop:skills-update'` (payload `string[]` of disabled names) → updated catalog.
- `skillsImport: 'desktop:skills-import'` (payload `{ kind: 'files' | 'folder', overwrite?: boolean }`) → `{ ok, result?: { imported: string[], skipped: SkillImportSkip[], diagnostics: WorkspaceSkillDiagnostic[] }, catalog }`.
- `skillsRemove: 'desktop:skills-remove'` (payload `{ path: string }`) → `{ ok, catalog }`.
- `EVENTS.skills` carries `{ disabledSkills, skills, diagnostics }` after any mutation.

All handlers reject untrusted callers, mirroring `createToolCatalogIpcHandlers`. Logic lives in a DI-testable factory (`createSkillsIpcHandlers`) so file/dialog effects can be faked.

### Disabled skills live in preferences

`AppPreferences` gains `disabledSkills: string[]` (default `[]`). Sanitization keeps only strings matching the Agent Skills name pattern, dedupes, and caps at `SKILL_COUNT_LIMIT`. At run assembly, after `loadWorkspaceSkills(root)`, filter out names in the disabled set before calling `buildCopilotPrompt`. Applies to both Copilot and automation branches; capture runs never load skills.

Stale names (skill deleted or renamed) stay in preferences but have no effect; they are re-sanitized on the next update.

### Import pipeline

Renderer triggers `skillsImport`; the main process opens the dialog and reads files itself:

```
kind=files  → dialog.showOpenDialog({ properties:['openFile','multiSelections'], filters:[{name:'Markdown', extensions:['md']}] })
kind=folder → dialog.showOpenDialog({ properties:['openDirectory'] })
```

Per candidate, before writing:

1. Read as a buffer; reject NUL bytes or invalid UTF-8.
2. `parseSkillFrontmatter` must yield a name and description.
3. `isValidSkillName`, description ≤ 1024 chars, body ≤ 32 KiB.
4. Folder kind requires `SKILL.md` at the folder root; a chosen `.md` named `SKILL.md` is treated as a folder skill, any other `.md` as a flat skill.

Destination rules:

- Folder skill → `skills/<name>/SKILL.md` (copy only `SKILL.md`; extra files are ignored in this phase).
- Flat skill → `skills/<name>.md`.

Conflict rules: if the destination exists and `overwrite` is false, skip with `conflict`; if true, replace via a temp file + rename. Import never merges directories; overwrite replaces the skill root (`SKILL.md` only for folders).

Containment and atomicity: resolve the canonical workspace root and `skills/` (create with `0o700` if missing), reject symlink escapes with `isInsideWorkspace`, write to a temp name inside `skills/`, then rename into place. Cap one import batch at 100 files and 1 MiB per source file to bound work; larger sources are skipped with diagnostics.

### Removal

`skillsRemove` accepts the workspace-relative path from the catalog only, not an arbitrary string: it must start with `skills/`, resolve inside the canonical root without following the final symlink, and then `unlink` a flat file or `rm -r` a skill directory. The UI requires confirmation and refreshes the catalog from the response.

### Skills pane UI

- Header card: workspace skills root path (or "AI 工作区不可用"), counts, 导入技能 button with a dropdown (选择 Markdown 文件 / 选择文件夹) and an 覆盖同名技能 checkbox (default off).
- Import results show counts plus per-item skip reasons (conflict, invalid name, too large, unreadable) and refresh the list.
- List: one row per skill — name (code), 文件夹/单文件 tag, description, size, delete button, enable switch. Disabled rows dim. Optimistic switch update with revert on failure.
- Diagnostics card lists invalid entries with path and human-readable reason; it is hidden when empty.
- Empty state explains the expected `skills/<name>/SKILL.md` layout.

## Risks / Trade-offs

- **Import writes user files**: mitigated by validating first, temp+rename, canonical containment, explicit overwrite, and a 1 MiB/100-file batch cap.
- **Removing the rail entry while `add-tool-catalog` is unarchived**: archive order is 自动任务 → add-tool-catalog (backend) → add-ai-custom-skills (after manual check) → this change; code removal is owned here.
- **Skill name changes break references**: disabling is by name, so a renamed skill re-enables implicitly; acceptable for user-authored files.
- **Large skills pane on small windows**: rows use min-width 0 + ellipsis, consistent with the existing tool rows.
- **Sub-tab nesting depth**: two tab bars (settings + AI) could confuse keyboard focus; labels and test ids keep them distinguishable, and the inner bar is visually secondary.

## Migration Plan

- `disabledSkills` is additive; missing fields load as `[]`.
- No data migration; `skills/` is created on first import only.
- Existing hand-written skills appear immediately in the list; no files are touched until the user imports, deletes, or toggles.
- API keys and provider config are untouched.

## Open Questions

None blocking. Zip import and in-app editing are deliberately deferred.
