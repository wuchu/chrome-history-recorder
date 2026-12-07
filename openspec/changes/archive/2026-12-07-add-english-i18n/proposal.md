## Why

The desktop product is Chinese-only by construction, not by decision. The `i18n-support` capability was retired in `2026-12-06-replace-extension-with-chrome-bridge`, and `2026-12-02-migrate-options-console-to-ui` explicitly dropped `react-i18next` in favour of Chinese literals. Nothing replaced them: there are no locale catalogs, no language provider, no language switcher, and no key-parity tooling. The `language` config field still defaults to `zh-CN` and is read by no caller.

The result is not a clean Chinese interface but three-way mixed copy:

| Surface | Current language | Reason |
| --- | --- | --- |
| Application copy | Chinese | Hard-coded literals |
| antd built-in text (Modal default OK/Cancel, `Empty` "No data", Pagination) | English | `ConfigProvider` receives `theme` only, never `locale` |
| Native application menu (`desktop/src/menu.ts`) | English | Hard-coded |
| Native tray, context menu, permission dialogs (`desktop/src/main.ts`) | Chinese | Hard-coded |
| Page titles | Mixed | `Trove`/`Copilot`/`Media Library` beside `自动任务`/`标签`/`设置` |

Adding English therefore means building the missing channel and migrating roughly 800 literal-bearing lines in one coordinated change, not filling in an existing table. The scale also argues for guardrails: without a parity check and a hardcoded-literal ratchet, every new screen re-creates the same debt.

## What Changes

- Add a shared, dependency-free locale package holding the `zh-CN` and `en` catalogs, a typed `t()` resolver, locale detection, and `Intl`-based formatting helpers. Both the renderer and the Electron main process consume the same catalogs.
- Add a React locale provider in `packages/ui` that composes with the existing theme provider and wraps all eight React document entries; the two frameworkless static documents are localized through a locale parameter. The provider supplies the message dictionary, the Ant Design `locale` prop, the dayjs locale, and the document `lang` attribute.
- Make `config.language` authoritative again: read at startup, applied to renderer and native surfaces, and selectable in Settings alongside theme. Existing installs keep Chinese because their persisted config already says `zh-CN`; only a profile with no persisted config follows the host locale.
- Migrate hard-coded copy in dependency order: shell and high-traffic surfaces first, then native Electron surfaces, then the long tail. The two vestigial `FALLBACK_TEXT` maps in the media components are folded into the real catalogs and their duplicate local `t()` helpers are deleted.
- Localize the native layer: application menu, tray menu, context menus, permission and confirmation dialogs, tab fallback titles, Agent status labels, and AI-provider health reasons.
- Change workspace configuration failures to carry a stable `code` plus interpolation `params`, so the settings surface renders them in the active language. The existing human-readable message stays populated for logs and process boundaries that cannot localize.
- Add tooling: a key-parity check between locales and a ratcheting scan that fails when new Chinese literals appear in `packages/ui/src` outside the catalogs. The English option only becomes selectable in Settings when parity passes.
- Do **not** make UI language affect AI prompt templates. The single-template, language-independent prompt engine from `2026-11-20-configurable-ai-prompt-templates` is preserved and the independence is now stated as a requirement.

## Capabilities

### New Capabilities

- `desktop-localization`: locale catalogs, key typing and parity, locale selection and persistence, provider wiring, Ant Design/dayjs/`Intl` integration, and the tooling that keeps coverage from regressing.
- `desktop-native-copy`: the Electron main process renders menus, tray, context menus, and dialogs in the selected locale, rebuilt when the selection changes.

### Modified Capabilities

- `app-config-store`: the `language` field becomes a setting that is read and applied rather than stored and ignored, with host-locale detection only for unpersisted profiles.
- `app-workspace-selection`: workspace validation and update failures return a machine-readable reason (`code` + `params`) in addition to a message, so the console can localize them.
- `desktop-ui-package`: every UI document initializes the locale provider and declares its language dynamically; page titles come from the catalogs.
- `ai-prompt-templates`: prompt template selection SHALL NOT depend on the interface language, locking the existing behavior as a contract.

## Impact

- New package: `packages/i18n` (source, `dist`, tests). Joins the root build chain ahead of `vfs`, and `pnpm build:app` / `dev:app` follow.
- `packages/ui`: new `src/i18n/` module; provider swap in eight `main.tsx` entries; catalog migration across 31 files carrying 839 Chinese lines, led by `SettingsPage.tsx` (138), `MediaLibrary.tsx` (97), `Shell.tsx` (85), `AutomationsPage.tsx` (74), `AiChatSettingsCard.tsx` (66), `TagsPage.tsx` (44); a new language selector in the appearance card; ten `pages/*.html` `lang` and `<title>` updates.
- `packages/desktop`: `src/main.ts` (69 Chinese lines) for menus, dialogs, tab titles, and status labels; `src/menu.ts` moves from hard-coded English into the shared catalogs; `src/ipc/contract.ts` and the preload bridge gain the locale field; `app.commandLine.appendSwitch('lang', ...)` becomes locale-driven.
- `packages/app`: `src/workspace-config.ts` (30 lines) error payload shape and `src/types.ts` language normalization; prompt templates unchanged.
- Tests: 105 Chinese-asserting lines in `packages/ui/test` keep passing by resolving the `zh-CN` catalog by default; new parity and English-coverage tests are added rather than the old assertions rewritten.
- Tooling and CI: two new root scripts (`i18n:check`, `i18n:baseline`) and a `.github/workflows` step.
- Sequencing: `rename-to-trove` is complete but not yet archived and edits the same lines in `Shell.tsx`, `pages/*.html`, and the settings copy. Archive it first so brand strings land before keys.
- Users: no data, config-schema, or credential migration. Existing installs launch in Chinese exactly as today.
