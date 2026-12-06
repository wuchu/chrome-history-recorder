## Why

设置 › AI is a single, ever-growing card stack mixing providers, personality, workspace, and Ollama pipeline settings, while tool switches live in a provisional rail destination and skills can only be discovered, never inspected or imported. Users cannot tell which capabilities the assistant has, and adding a skill means hand-editing files in the workspace.

## What Changes

- Restructure 设置 › AI into five sub-tabs: 提供商, 助手, 工具, 技能, and Ollama 视觉. Existing cards move into exactly one sub-tab; draft form state survives sub-tab switches.
- Move the tool catalog surface into 设置 › AI › 工具. Remove the provisional 工具 rail destination, `tools.html`, Vite page entry, rail item, and Cmd-number mapping; the rail returns to six destinations and Cmd+5 selects 自动任务.
- Add a 技能 management surface in 设置 › AI › 技能:
  - list discovered skills with name, description, folder/file source, size, and enabled state;
  - surface loader diagnostics (missing frontmatter, invalid name, oversize, duplicate, symlink escape) instead of hiding invalid entries;
  - enable or disable each skill, persisted per profile in `disabledSkills` and applied to the skills index of Copilot and automation runs;
  - delete a skill with confirmation;
  - import one or more `.md` files, or a folder containing `SKILL.md`.
- Import validates frontmatter, skill name, description, and body caps before writing, rejects non-UTF-8 and path escapes, resolves same-name conflicts explicitly (skip by default, overwrite on request), and writes atomically under `<AI workspace>/skills/`.
- Add IPC and bridge operations for skill listing, import, removal, and enable updates.
- Move the existing Ollama cards into their own sub-tab without behavior changes.

## Capabilities

### New Capabilities

- `desktop-skill-management`: the skill catalog listing and diagnostics, per-skill enable state and run filtering, skill import, and skill removal.

### Modified Capabilities

- `desktop-options-console`: the AI tab becomes a five-sub-tab surface that hosts the provider, assistant, tool, skill, and Ollama panes; 工具 is no longer a rail destination.

## Impact

- `packages/ui/src/sections/settings/`: sub-tab structure, moved AI cards, new 工具 and 技能 panes.
- `packages/ui/src/sections/tools/`, `packages/ui/pages/tools.html`, Vite input, rail/title/shortcut plumbing, and their tests are removed or relocated.
- `packages/desktop/src/skills/` (new) or `agent/skills.ts`: import, removal, and catalog listing with containment and atomic writes.
- `packages/desktop/src/main.ts`, `ipc/contract.ts`, `preload.ts`: `disabledSkills` preference, skill IPC, broadcast, and per-run skill filtering.
- `packages/ui/src/bridge/types.ts`, settings and new panel tests.
- No changes to tool manifests, tool policy, media archive, classification, or Keychain handling.
