## 1. Rail cleanup

- [x] 1.1 Remove `tools` from `SectionId`, `SECTION_DEFINITIONS`, rail items, section titles, and the Cmd-number map (Cmd+5 selects 自动任务 again).
- [x] 1.2 Delete `packages/ui/pages/tools.html`, its Vite input, and `sections/tools/main.tsx`; update app-route, shell shortcut, and page tests.
- [x] 1.3 Keep the catalog UI code as a reusable panel (moved in section 3); remove the standalone page styles and entry.

## 2. AI sub-tabs

- [x] 2.1 Add an inner tab bar to the AI pane with `providers`, `assistant`, `tools`, `skills`, `ollama-visual`, defaulting to `providers`, with stable test ids.
- [x] 2.2 Split `AiChatSettingsCard` into a provider card and an assistant section (personality + working directory) sharing one agent-config load/mutation hook.
- [x] 2.3 Move the Ollama cards into the Ollama 视觉 sub-tab unchanged.
- [x] 2.4 Add tests for default sub-tab, mapping, draft preservation, and deferred rendering.

## 3. Tools pane in settings

- [x] 3.1 Extract the catalog UI into `packages/ui/src/sections/settings/ToolsSettingsCard.tsx` without the `ConsolePage` wrapper.
- [x] 3.2 Render it in the AI 工具 sub-tab with summary, category cards, switches, and 全部启用.
- [x] 3.3 Replace the old tools-page tests with settings-scoped tests for loading, toggling, failure revert, and restore-all.

## 4. Skills backend

- [x] 4.1 Add `disabledSkills` to `AppPreferences` with defaults, sanitization (valid names, dedupe, cap), and persistence.
- [x] 4.2 Add a skills catalog module that lists discovered skills with diagnostics and enabled state, and that applies the existing loader rules.
- [x] 4.3 Implement import for `.md` files and `SKILL.md` folders: validation, conflict skip/overwrite, temp+rename, containment, non-UTF8/NUL rejection, 1 MiB per source, 100-file batch cap.
- [x] 4.4 Implement removal restricted to catalog paths under `skills/`, without following the final symlink.
- [x] 4.5 Filter disabled skills before building the Copilot and automation skills index; leave capture runs untouched.
- [x] 4.6 Add contract types, IPC channels, preload/bridge methods, the `skills` broadcast event, and a DI-testable handler factory registered in `main.ts`.
- [x] 4.7 Add tests: preference sanitization, catalog/diagnostics, import paths and conflicts, invalid/non-text sources, escape rejection, removal containment, run filtering, and untrusted IPC.

## 5. Skills pane UI

- [x] 5.1 Build the skills pane: list rows, source tags, size, enable switches, delete confirmation, diagnostics card, unavailable/empty states.
- [x] 5.2 Add import controls: dropdown (Markdown files / folder), overwrite checkbox (default off), result summary with skip reasons, refresh after mutation.
- [x] 5.3 Add styles consistent with the console cards, with ellipsis and disabled-row treatment.
- [x] 5.4 Add jsdom tests for listing, disabling, import result handling, delete confirmation, and diagnostics rendering.

## 6. Verification

- [x] 6.1 Run the filtered Vitest suites from the repository root.
- [x] 6.2 Run `pnpm --filter ui build` and the desktop TypeScript check.
- [x] 6.3 Run ESLint and Prettier on changed files.
- [x] 6.4 Launch the development app and verify sub-tab switching, tool toggle persistence, skill import (files and folder), conflict skip, enable/disable persistence across restart, and diagnostics (app-window-only screenshots, deleted after).
- [x] 6.5 Archive in order: `add-automation-tasks`, `add-tool-catalog`, `add-ai-custom-skills` (after its 4.2 manual check), then this change.
