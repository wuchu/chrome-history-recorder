## 1. Prerequisites and inventory

- [x] 1.1 Confirm `rename-to-trove` is complete before starting: all of its tasks are checked and the working tree uses the `Trove` brand (`Shell.tsx` document title, `pages/*.html` titles, settings copy). Archive that change during OpenSpec close-out.
- [x] 1.2 Seed `i18n-baseline.json` from the scan: 31 files / 637 literal-bearing lines in `packages/ui/src`, 18 files / 126 lines in `packages/desktop/src`, with per-file counts.
- [x] 1.3 Write the UI term table into a new "本地化" section stub in `ARCHITECTURE.md`: 媒体库→Library, 标签→Tags, 自动任务→Automations, 捕获→Capture, 回收站→Trash, 置信度→Confidence, 工作区→Workspace, 数据主页→Data home, 外观→Appearance, 首页→Home. Every recurring noun gets exactly one English rendering.
- [x] 1.4 Note the two deliberate exclusions in the stub so later phases do not "fix" them: macOS permission purpose strings in `packages/desktop/electron-builder.yml` (read by the system from the bundle) and the startup workspace guidance block in `packages/app/src/workspace-config.ts:545-555` (developer console output).

## 2. Locale package

- [x] 2.1 Create `packages/i18n`: `package.json` named `i18n`, `tsc` build to `dist`, `main`/`types`/`exports` following the `app` package shape, no runtime dependencies.
- [x] 2.2 Add `src/locales/zh.ts` as the source-of-truth catalog: `as const satisfies Record<string, string>`, flat dot-namespaced keys, namespaces `common`, `nav`, `shell`, `settings`, `library`, `mediaDetail`, `trash`, `tags`, `automations`, `chat`, `capture`, `omnibox`, `workspaceError`, `native.menu`, `native.tray`, `native.contextMenu`, `native.dialog`, `native.status`.
- [x] 2.3 Add `src/types.ts` exporting `LOCALES = ['zh-CN', 'en'] as const`, `Locale`, and `MessageKey = keyof typeof zh`.
- [x] 2.4 Add `src/locales/en.ts` typed `Record<MessageKey, string>` so an incomplete English catalog is a compile error. Start it with the strings phase 2 needs; it is filled phase by phase.
- [x] 2.5 Add `src/translate.ts`: `translate(locale, key, params?)` with `{name}` substitution, unsupplied placeholders left literal, unknown locale falling back to `zh-CN`; plus `tPlural(locale, key, count, params)` using `Intl.PluralRules`.
- [x] 2.6 Add `src/detect.ts`: `resolveLocale({ persistedLanguage, hostLanguages, hasPersistedConfig })` implementing the order explicit → persisted → host → `zh-CN`, mapping any `zh*` host value to `zh-CN`.
- [x] 2.7 Add `src/format.ts`: `formatDateTime(value, locale)`, `formatDate`, `formatRelative`, and a locale-aware byte-size formatter replacing the two duplicate `formatSize` helpers at `packages/ui/src/console/media/components/MediaDetail.tsx:61` and `packages/ui/src/shell/Shell.tsx:95`.
- [x] 2.8 Add `src/index.ts` as the single entry point and `packages/i18n/test/` Vitest suites for parity, interpolation, plural selection, locale fallback, detection order, and formatting. Include a case asserting that a missing host signal resolves to `zh-CN` and that `navigator.language` is never consulted (root `vitest.config.ts` runs `environment: 'node'`; jsdom would otherwise report `en-US`).
- [x] 2.9 Wire the package into the workspace build: prepend `i18n` to the root `build` chain in `package.json`, and to `build:app`, `dev:app`, `build:vfs`-adjacent scripts as needed; add `i18n: workspace:*` to `packages/ui` (dependency) and `packages/desktop` (dependency).

## 3. Coverage guard tooling

- [x] 3.1 Add `scripts/check-i18n-parity.mjs`: assert the `zh` and `en` key sets are identical, that no `en` value contains CJK, that no `zh` value is empty, and report keys referenced by no source file.
- [x] 3.2 Add `scripts/check-i18n-literals.mjs`: scan `packages/ui/src`, `packages/ui/pages/**/*.html`, and `packages/desktop/src` for Chinese string literals, skip `packages/i18n/src/locales/**`, compare per-file counts against `i18n-baseline.json`, and fail only when a count increases. Print the decreasing total.
- [x] 3.3 Add root scripts `i18n:check`, `i18n:scan`, and `i18n:baseline:update` in `package.json`; run `i18n:check` from `pnpm lint` so the guard is part of the normal loop.
- [x] 3.4 Verify both scripts fail on an intentionally broken catalog and pass on the seeded baseline.

## 4. Renderer localization provider

- [x] 4.1 Add `packages/ui/src/i18n/context.ts` and `provider.tsx`: locale state, `useI18n()` returning `{ t, tPlural, locale, format }`, and `document.documentElement.lang` sync.
- [x] 4.2 Restructure `packages/ui/src/theme/provider.tsx` so it stops rendering `ConfigProvider` and exposes only theme state and palette; the localization provider becomes the single `ConfigProvider` host carrying both `theme` and `locale`.
- [x] 4.3 Import `antd/locale/zh_CN` and `antd/locale/en_US`, and set the dayjs locale to match, in the localization provider.
- [x] 4.4 Add an `AppProviders` composition in `packages/ui/src/i18n/` and switch all eight entry points to it: `src/shell/main.tsx`, `src/chat/main.tsx`, `src/sections/library/main.tsx`, `src/sections/tags/main.tsx`, `src/sections/automations/main.tsx`, `src/sections/settings/main.tsx`, `src/capture/main.tsx`, `src/omnibox/main.tsx`.
- [x] 4.5 Merge rather than replace the locale in the nested `ConfigProvider` at `packages/ui/src/chat/CopilotApp.tsx:464-466`.
- [x] 4.6 Expose the host locale to renderers through a new `appGetHostLocale` IPC (`ipc/contract.ts`, `preload.ts`, `bridge/types.ts`) so resolution can use `app.getLocale()` without consulting `navigator.language`; the preload conformance type test covers the added method.
- [x] 4.7 Run `pnpm dev` and capture the library, settings, automations, and chat surfaces before and after the `locale` prop alone, to catch Ant Design width and label shifts on the still-Chinese interface.

## 5. Main-process locale plumbing

- [x] 5.1 Extend the app configuration RPC with `getConfigStatus` returning `{ config, hasPersistedConfig }`, reusing `ConfigStore.hasPersistedConfig()` in `packages/app/src/config-store.ts:60`, so the renderer can distinguish a fresh profile from an existing install.
- [x] 5.2 Resolve the locale once per document in `DesktopLocaleProvider` with `resolveLocale()`, using `getConfigStatus()` plus the `appGetHostLocale` value, and cache it in local storage only to avoid a first-paint flash.
- [x] 5.3 Make `app.commandLine.appendSwitch('lang', ...)` at `packages/desktop/src/main.ts` derive from the host via `localeFromHost(app.getLocale())` (`zh-CN` or `en-US`), since persisted configuration is owned by the backend process and unavailable before `app.whenReady()`.
- [x] 5.4 Expose the host locale over the preload bridge (`appGetHostLocale`) rather than an initial snapshot: persistence is async and the renderer must await backend startup to know whether a profile is fresh.
- [x] 5.5 Push each resolved locale from the renderer over `appSetLanguage`; the main process stores it as the native override, persists it in app preferences, and rebuilds the application and tray menus. Context menus are built at open time. Already-open dialogs keep their text.
- [x] 5.6 Add a desktop test that a pushed native locale switches `nt()` output, interpolates parameters, and that clearing the override restores the source locale (`packages/desktop/test/native-i18n.test.ts`).

## 6. Shell and high-traffic surfaces

- [x] 6.1 Migrate `packages/ui/src/shell/Shell.tsx` (85 lines): `NAV_ITEMS` and the section title map at 56-69, `PERMISSION_LABELS` at 71-82, the `Trove · <section>` document-title template, the address placeholder at 1168, the in-page find placeholder at 1190, and the remaining dialog and tooltip copy. Keep the product name `Trove` untranslated and keep `id` values such as `home` and `library` stable.
- [x] 6.2 Migrate `packages/ui/src/sections/settings/SettingsPage.tsx` (138 lines), starting with the appearance card at 327-342 where the language control will live.
- [x] 6.3 Migrate `packages/ui/src/console/media/MediaLibrary.tsx` (97 lines): sort labels at 82-88 keeping `value` strings such as `captured_at:desc` unchanged, and `SUGGESTION_GROUP_LABELS` at 93-100.
- [x] 6.4 Delete the duplicated `FALLBACK_TEXT` maps and local `t()` helpers in `packages/ui/src/console/media/components/MediaDetail.tsx:87-94` and `packages/ui/src/console/media/components/MasonryItem.tsx:14-21`; move `delete.confirm` and `delete.title` into the catalogs and repoint all 28 call sites to `useI18n()`.
- [x] 6.5 Migrate `packages/ui/src/sections/settings/MediaStorageCard.tsx` (22 lines) including the restart `Modal.confirm` copy at 38-43.
- [x] 6.6 Migrate `packages/ui/src/console/media/components/VirtualMasonryGrid.tsx` (4 lines) empty and loading states.
- [x] 6.7 Lower `i18n-baseline.json` for each migrated file and confirm `packages/ui/test` still passes with the `zh-CN` default.

## 7. Native Electron copy

- [x] 7.1 Migrate `packages/desktop/src/menu.ts` (26-65) into `native.menu.*`. Its current English labels become the `en` values; write the matching `zh-CN` values.
- [x] 7.2 Migrate the tray menu and Agent status label map in `packages/desktop/src/main.ts:1438-1485`, keeping the status identifiers (`queued`, `running`, `paused`, `waiting_for_user`, `interrupted`) unchanged.
- [x] 7.3 Migrate the page context menu in `packages/desktop/src/main.ts:2283-2334`.
- [x] 7.4 Migrate the permission dialog defaults at `packages/desktop/src/main.ts:1591-1592` and the Agent close-tab confirmation at 2788-2791 into `native.dialog.*`.
- [x] 7.5 Migrate the tab fallback titles at `packages/desktop/src/main.ts:549` and 587.
- [x] 7.6 Convert the AI provider availability reasons at `packages/desktop/src/main.ts:814-926` and the connection test messages at 1014-1076 into stable reason codes returned over the bridge, with catalog text resolved in the settings surface.
- [x] 7.7 Migrate the remaining desktop literals: `copilot/copilot-manager.ts` (8), `copilot/copilot-approval-broker.ts` (6), `automation/defaults.ts` (6), `automation/service.ts` (2), `automation/scheduler.ts` (2), `automation/task-store.ts` (3), `agent/tools/catalog.ts` (10), `browser/app-routes.ts` (5), `browser/omnibox-suggestions.ts` (2), `browser/search-engines.ts` (1), `agent/sign-in.ts` (4).
- [x] 7.8 Run `pnpm --filter desktop check:tabs`, `check:dock`, and `check:identity`, and switch the language in development to verify tray, application menu, and a right-click context menu render in English.

## 8. Long-tail surfaces

- [x] 8.1 Migrate `packages/ui/src/sections/automations/AutomationsPage.tsx` (74 lines), including `Empty` descriptions and `Popconfirm`/`Modal` button labels at 295-456.
- [x] 8.2 Migrate `packages/ui/src/sections/tags/TagsPage.tsx` (44 lines) including placeholders at 239-266.
- [x] 8.3 Migrate the settings cards: `AiChatSettingsCard.tsx` (66), `SkillsSettingsCard.tsx` (37), `ToolsSettingsCard.tsx` (18), `AiSettingsPane.tsx` (4), `SettingsTabs.tsx` (4). Preserve the default Gemini base URL and any other value that is configuration rather than copy.
- [x] 8.4 Migrate the chat surface: `chat/view-model.ts` (37), `chat/CopilotApp.tsx` (17), `chat/ToolTimeline.tsx` (7), `chat/Composer.tsx` (7) including the placeholder at 164, `chat/HistoryDrawer.tsx` (6), `chat/ApprovalCard.tsx` (3), `chat/TurnActivity.tsx` (2).
- [x] 8.5 Migrate `packages/ui/src/capture/CapturePanel.tsx` (24) and `packages/ui/src/omnibox/OmniboxPanel.tsx` (5).
- [x] 8.6 Migrate console modules: `console/media-search-query.ts` (39) and `console/media-search-suggestions.ts` (34) — separate user-facing labels from query grammar tokens, which must stay locale-independent — plus `console/types.ts` (10), `console/media/tag-utils.ts` (5), `console/runtime.ts` (2), `console/hooks/useConsoleData.ts` (3).
- [x] 8.7 Localize `packages/ui/pages/static/start.html` (7 lines) and `packages/ui/pages/static/error.html` (3): the main process appends the active locale as a query parameter when it navigates to them, and each page selects between two inline dictionaries for its heading and guidance text. Keep the `Trove` heading untranslated so `packages/desktop/scripts/check-renderer-build.mjs` continues to pass. Then set every `pages/*.html` `<title>` from the catalog at runtime while keeping `lang="zh-CN"` as the committed default.
- [x] 8.8 Add the language selector to the appearance section in `SettingsPage.tsx`, wired through `runtime.updateConfig({ language })`, and verify `config:updated` re-renders the renderer and rebuilds native menus without a restart.

## 9. Cross-process error and formatting contract

- [x] 9.1 Add a `params` field to `WorkspaceConfigError` in `packages/app/src/workspace-config.ts:76-81` and populate it at every throw site between lines 257 and 385, including the volume, parent, and database path values currently interpolated into Chinese sentences.
- [x] 9.2 Keep `message` populated with the existing Chinese text so logs, `console.warn`, and any non-renderer consumer are unchanged.
- [x] 9.3 Return `code` and `params` on the `setWorkspacePath` failure result and extend `WorkspacePathUpdateResult` in `packages/ui/src/console/types.ts`.
- [x] 9.4 Render workspace failures in `packages/ui/src/console/hooks/useConsoleData.ts` through `workspaceError.<code>` catalog entries with interpolated parameters.
- [x] 9.5 Replace locale-free formatting: pass the active locale to the `toLocaleString()` calls at `packages/ui/src/console/media/components/MediaDetail.tsx:287` and 309, and route remaining date and size rendering through `packages/i18n` `format.ts`.
- [x] 9.6 Add tests asserting an English workspace-path rejection renders English copy with the interpolated path, and that a `zh-CN` rejection renders the same text as today.

## 10. Close-out, coverage, and documentation

- [x] 10.1 Bring `i18n-baseline.json` to zero Chinese literals outside the catalogs for `packages/ui/src` and `packages/desktop/src`, and confirm `pnpm i18n:scan` fails on a re-added literal.
- [x] 10.2 Add Ant Design `Empty`, `Modal`, and `Popconfirm` default-text regression checks in both locales so a future `ConfigProvider` change cannot silently reintroduce mixed copy.
- [x] 10.3 Confirm the 105 Chinese-asserting lines in `packages/ui/test` still pass untouched, and that new coverage tests the mechanism rather than restating translated copy.
- [x] 10.4 Keep the language selector hidden whenever the literal scan reports a nonzero total, so the option never appears over an incomplete interface.
- [x] 10.5 `pnpm lint` already covers parity through 3.3 and `.github/workflows/lint.yml` already invokes it; add an explicit `pnpm i18n:scan` step to `lint.yml` so the literal ratchet reports its own line in CI rather than failing inside ESLint output.
- [x] 10.6 Complete the `ARCHITECTURE.md` localization section: the four-surface inventory, the catalog layout, the resolution order, and the term table from 1.3.
- [x] 10.7 Correct the stale `ARCHITECTURE.md:666-668` claim about multilingual classification prompts, which conflicts with prompt language independence, and state in README that the interface supports Chinese and English.
- [x] 10.8 Run `pnpm format:check`, `pnpm lint`, `pnpm test`, `pnpm build`, and `pnpm --filter desktop check:renderer`, then verify in `pnpm dev` that switching to English and back updates the renderer, the tray menu, the context menu, page titles, and date formatting. Use only the development profile; do not read or modify production data.
- [x] 10.9 Sync the delta specs into `openspec/specs/` (`desktop-localization` and `desktop-native-copy` created; `app-config-store`, `app-workspace-selection`, `desktop-ui-package`, `ai-prompt-templates` updated) when the change is archived.
