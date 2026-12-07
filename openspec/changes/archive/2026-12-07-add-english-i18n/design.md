## Context

Localization was designed once, for the Vue Chrome extension (`2026-06-07-add-i18n-dark-mode`, `locales/zh.json` + `locales/en.json`), then dropped twice: `2026-12-02-migrate-options-console-to-ui` removed `react-i18next` because "the desktop UI is Chinese-only today", and `2026-12-06-replace-extension-with-chrome-bridge` deleted the `i18n-support` spec folder. What survives is a seam rather than a system: `MediaDetail.tsx:87-94` and `MasonryItem.tsx:14-21` each define an identical `FALLBACK_TEXT` with two keys and a local `t(key, fallback)` whose resolution order is fallback → map → raw key. Twenty-eight call sites pass a Chinese fallback, so behavior is Chinese regardless of the key.

The scan for this change counts Chinese-bearing lines per execution environment. Only the first is reachable from a React context:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ ① renderer / React        packages/ui/src      839 lines / 31 files         │
│                              └─ 637 lines carry string literals             │
│    SettingsPage 138 · MediaLibrary 97 · Shell 85 · AutomationsPage 74       │
│    AiChatSettingsCard 66 · TagsPage 44 · view-model 37 · media-search 73    │
├─────────────────────────────────────────────────────────────────────────────┤
│ ② native / Electron main  packages/desktop/src 126 lines / 18 files         │
│    main.ts 69: tray menu (1438-1485), context menu (2283-2334),             │
│              permission dialog (1591), AI close-tab confirm (2788),         │
│              provider health reasons (814-926), tab fallback titles (549)   │
├─────────────────────────────────────────────────────────────────────────────┤
│ ③ backend / app process   packages/app/src      43 lines                    │
│    workspace-config.ts 30: throws whole Chinese sentences (275-367)         │
│    prompt-templates.ts 10: AI prompts — copy, but not UI chrome            │
├─────────────────────────────────────────────────────────────────────────────┤
│ ④ static HTML / OS layer  packages/ui/pages      lang="zh-CN" × 10          │
│    start.html, error.html; electron-builder usage descriptions             │
└─────────────────────────────────────────────────────────────────────────────┘
```

Two facts shape the design. First, the Chinese text is user-visible, not incidental: only six lines across the three source trees are Chinese comments, so a literal sweep is a translation sweep. Second, the codebase already has a shared-source precedent — `packages/desktop/package.json` exports `./ipc/contract` as raw TypeScript that `packages/ui` imports (`bridge/types.ts:91`), so cross-package sharing is an accepted pattern here.

Relevant constraints: `ConfigStore` already persists `language` and exposes `hasPersistedConfig()` (`config-store.ts:60`). The renderer reaches configuration through `runtime.getConfig()` / `updateConfig()` (`runtime.ts:103-108`), the same path a language selector needs. `vitest.config.ts` runs in a Node environment, and 105 lines of `packages/ui/test` assert Chinese copy directly.

## Goals / Non-Goals

**Goals:**

- Give every user-visible string in all four environments a `zh-CN` and an `en` form, resolved from one catalog source.
- Keep the default experience byte-identical for existing installs, and make English selectable in one interaction.
- Make Ant Design, dayjs, `Intl` formatting, and the document `lang` follow the same selection as application copy, so one setting moves the whole interface.
- Prevent regression: key parity is a build failure, and new hard-coded Chinese in migrated files is a lint failure.
- Ship incrementally so each phase is reviewable, with the language selector hidden until coverage justifies it.

**Non-Goals:**

- Adding locales beyond `zh-CN` and `en`. The catalog shape supports more; this change ships two.
- Translating AI prompt templates or making interface language affect model output. That reverses `2026-11-20-configurable-ai-prompt-templates` D1 and is a product decision about generation quality, not UI chrome.
- Translating `README.md`, `ARCHITECTURE.md`, or the internal checklists. They are developer documents, and `openspec/terminology-glossary.md` already governs OpenSpec document translation in the opposite direction.
- Runtime language switching without a reload for already-open native dialogs.
- Extracting a translation-management workflow, vendor format (XLIFF/PO), or in-context editor.
- Renaming the `language` config field or migrating its stored values.

## Decisions

### D1: A dedicated `packages/i18n` package, not UI-local catalogs

Catalogs live in a new dependency-free package consumed by both `ui` and `desktop`. `app` deliberately does not depend on it.

The Electron main process cannot read a React context, so a `packages/ui/src/locales/` layout would force a second catalog for the 126 native lines and guarantee drift — tray labels and their renderer equivalents already differ in wording (`Shell.tsx:56-61` "自动任务" versus `main.ts:1458` "暂停 Agent"). Keeping the renderer and main process on one object is the entire point of the exercise.

Placing catalogs in `packages/app` was rejected: `ui` does not depend on `app`, and adding that edge would make the React package depend on the storage and vision backend to render a button label. Reusing the `desktop/ipc/contract` source-export trick was rejected for the same category reason — that module describes IPC shape, not copy, and a runtime import of `desktop` from `ui` inverts the intended layering.

`i18n` is built by `tsc` into `dist` like `vfs` and `app`, and is first in the root `build`, `build:app`, and `dev:app` chains. Its public API is data plus pure functions: `LOCALES`, `resolveLocale()`, `translate(locale, key, params)`, and formatting helpers. No React, no Electron.

### D2: Flat dot-namespaced keys with a self-typed dictionary, no i18next

Keys follow the convention the surviving `t()` seam already uses: `mediaDetail.capturedAt`, `trash.purge`, `nav.library`. Values are flat strings with named `{param}` placeholders.

`zh` is the source of truth and its shape derives the key union:

```ts
const zh = { 'nav.home': '首页', /* … */ } as const satisfies Record<string, string>;
export type MessageKey = keyof typeof zh;
export const en: Record<MessageKey, string> = { 'nav.home': 'Home', /* … */ };
```

`Record<MessageKey, string>` makes a missing or extra English key a `tsc` error rather than a runtime surprise, which is most of the parity guarantee for free. Nesting the objects by namespace and flattening at build time is the considered alternative; it stays available as an internal refactor because `MessageKey` is derived, so key spelling can change without touching call sites.

`react-i18next` is not reintroduced. Two bundled locales, no server loading, no namespaces at runtime, and a Node test environment do not justify a runtime, a provider, and a suspense path — and the project removed it once on these grounds. Pluralization uses `Intl.PluralRules` behind a `tPlural(key, count, params)` helper rather than ICU syntax, since only a handful of strings need it.

### D3: The provider is a sibling of the theme provider, composed once per document

`packages/ui/src/i18n/provider.tsx` exports `DesktopLocaleProvider`, which owns locale state, applies `document.documentElement.lang`, and renders `<ConfigProvider locale={...} theme={...}>`. `DesktopThemeProvider` keeps owning theme state and stops rendering `ConfigProvider` directly; it becomes the inner consumer that reads the merged context. The eight `main.tsx` entries swap one wrapper name.

Wiring `locale` into the existing `ConfigProvider` (`theme/provider.tsx:120-128`) instead of adding a second one would save a component and produce nested providers each fighting over the same context; replacing it in place would entangle two orthogonal concerns in a module named `theme`. Composing both in a thin `AppProviders` used by every entry keeps one `ConfigProvider` and one responsibility per module. `CopilotApp.tsx:464-466` uses a nested `ConfigProvider` for button configuration only and must merge rather than overwrite the inherited `locale`.

Setting `locale` has an immediate payoff independent of English: today's untranslated antd defaults ("OK"/"Cancel"/"No data") collapse into Chinese where the app wants Chinese and English where it wants English.

`pages/static/start.html` and `pages/static/error.html` are frameworkless documents with inline scripts and no React tree to wrap. The main process passes the locale as a query parameter when it navigates to them, and each document selects between two small inline dictionaries. Duplicating the documents into per-locale build outputs was rejected: `packages/desktop/scripts/check-renderer-build.mjs` asserts the start page contains `Trove`, and two files would double that coupling for five strings. The brand string stays untranslated, so that guard keeps passing.

### D4: `zh-CN` remains the default; detection applies only to unpersisted profiles

Existing `config.json` files already contain `language: 'zh-CN'`, so honoring persisted config is a no-op for current users and only a fresh profile needs a rule. The order is: explicit user selection, then persisted config, then — when `ConfigStore.hasPersistedConfig()` is false — the host locale from `app.getLocale()`, mapped to `zh-CN` for any `zh*` value and `en` otherwise, with `zh-CN` as the final fallback for an unmapped locale.

The renderer performs this resolution because configuration is owned by the backend utility process; the desktop main process cannot read it directly. A new `getConfigStatus` RPC returns `{ config, hasPersistedConfig }`, and a new `appGetHostLocale` IPC returns `app.getLocale()` without relying on `navigator.language` (jsdom reports `en-US`). `resolveLocale()` stays pure and node-testable.

This is why the switch needs no migration and why a user who sets English once is never re-detected.

### D5: The renderer resolves, the main process follows

Main cannot know the persisted locale before `app.whenReady()`: configuration lives behind the backend process, which starts asynchronously. Two things still need a value at startup. The Chromium `lang` switch must precede initialization, so it derives from the host via `localeFromHost(app.getLocale())`; the application menu is built from the last native override persisted in app preferences, falling back to the host.

Each renderer then resolves the locale once (cached local storage prevents a flash), and pushes the result over `appSetLanguage`. Main stores it as the native override, persists it in app preferences for the next launch, and rebuilds the application and tray menus. Context menus are built at open time and therefore always current. Already-visible dialogs keep their original text; that is accepted rather than tracked, because they are modal and short-lived.

A selector change writes `language` through `updateConfig` and the same `appSetLanguage` path, so the configuration file, the renderer, and native surfaces move together with no restart.

### D6: Native surfaces call `translate()` synchronously; the catalogs are the only source

`menu.ts` loses its hard-coded English and both files resolve through `translate(locale, key)` against the `native.*` namespace. Tray and status labels move from an inline map (`main.ts:1438-1442`) into catalogs. This includes strings that look internal but are displayed: the provider health reasons at `main.ts:814-926` are surfaced in Settings as AI connection status.

macOS permission purpose strings in `electron-builder.yml` are a known exception. They are read by the system from the bundle before any application code runs and are fixed per build, so they stay Chinese in this change and are recorded as an accepted gap rather than pseudo-solved.

### D7: Backend errors gain `code` + `params`; the message stays populated

`WorkspaceConfigError` already carries a stable first argument (`'invalid-path'`, `'volume-missing'`, `'profile-mismatch'`, …) but the second is a finished Chinese sentence, and it crosses the RPC boundary into `useConsoleData.ts:155` where it can only be displayed verbatim.

The error keeps `message` — logs, `console.warn`, and any non-renderer consumer still need readable text — and additionally carries `params: Record<string, string | number>` for interpolation (`{volume}`, `{parent}`, `{dbPath}`). The renderer localizes via `translate(locale, \`workspaceError.${code}\`, params)`. Chinese stays the embedded message text so nothing that only reads `.message` changes appearance; the localized strings come from the English catalog entry.

The alternative — moving all message construction into the renderer and throwing codes alone — was rejected because `workspace-config.ts` also runs during startup, where no renderer exists to render anything.

### D8: A ratcheting scanner, not a clean sweep, gates coverage

Two root scripts, both wired into CI and `pnpm lint`:

- `i18n:check` asserts the key sets of `zh` and `en` match, no catalog value in `en` contains CJK, no `zh` value is Latin-only where a Chinese form is expected, and every key is referenced at least once.
- `i18n:baseline` scans `packages/ui/src` and `packages/desktop/src` for Chinese string literals outside `**/i18n/**`, compares against a committed per-file count baseline, and fails only on an increase.

The baseline makes the phasing honest: each phase lowers a number, the ratchet prevents backsliding, and an unmigrated file is visible debt in a tracked artifact instead of an undocumented guess. Reaching zero Chinese literals outside the catalogs is the exit criterion, and it is also what makes the English entry in the Settings selector safe to show.

### D9: Tests resolve Chinese by default so existing assertions survive

The Node test environment has no Electron `app.getLocale()` and no persisted config, so `resolveLocale()` falls back to `zh-CN` there. The 105 Chinese-asserting lines in `packages/ui/test` keep passing untouched, and `MediaDetail.tsx` / `MasonryItem.tsx` tests gain a case that renders with `en` to prove the seam works. New tests target the mechanism (parity, fallback, interpolation, plural, provider) rather than restating copy, so translation edits stop breaking tests.

Host detection deliberately does not consult `navigator.language`. The root `vitest.config.ts` sets `environment: 'node'` and the UI render tests opt into jsdom per file (`// @vitest-environment jsdom`), where `navigator.language` is `en-US`; treating it as a detection input would silently flip every existing Chinese assertion. The only accepted host signal is the Electron main process value from `app.getLocale()`, delivered through the bridge, which is absent in tests and in `pnpm dev:ui` — and absence means the documented `zh-CN` fallback, not a guess.

### D10: One UI term table in `ARCHITECTURE.md`, not a per-package document

`packages/ui` and `packages/desktop` must not translate the same noun two ways: the media library's "标签" and `Shell.tsx`'s navigation entry are the same concept with different surrounding copy, and `MediaLibrary.tsx:93-100` already defines suggestion-group labels that duplicate navigation names. A canonical English rendering for each recurring product noun ships with phase 1 and lives in the new localization section of `ARCHITECTURE.md`, next to the existing architecture prose.

`openspec/terminology-glossary.md` is not extended. It governs English→Chinese translation of OpenSpec documents, carries two `馳次出现格式` typos, and reversing its direction in place would make both audiences harder to serve. The stale `ARCHITECTURE.md:666-668` claim about "多语言分类提示" is corrected in this change, since D4 makes prompt language independence explicit policy.

## Risks / Trade-offs

- **A large diff over hot files.** 637 renderer literal lines plus 126 native lines is the kind of change that is hard to review and easy to conflict with. Mitigation: phases land as separate commits with the ratchet count in the message, and no phase both restructures a component and translates it.
- **Half-translated states are visible while phases are in flight.** Mitigation: per D8 the language selector stays unexposed until the baseline reaches zero, so users never choose a language the app cannot honor.
- **`ConfigProvider locale` changes unrequested Chinese-surface text.** antd defaults flip from English to Chinese on components nobody explicitly translated, which can shift layout widths. Mitigation: phase 1 screenshots the library, settings, automations, and chat surfaces before and after the `locale` prop alone.
- **Startup ordering.** If the locale read ever slips after `appendSwitch('lang')` or after the first menu build, native and Chromium language disagree with the renderer. Mitigation: `resolveLocale()` is called once during profile resolution and the value is threaded, never re-read per surface.
- **Native dialogs that outlive a change.** An open dialog keeps its old language. Accepted: dialogs are modal and short, and re-creating them risks losing a pending permission decision.
- **Catalog drift from new code.** A new screen can still hard-code Chinese. Mitigation: the D8 ratchet fails the build on an increase, which is the only durable protection short of a lint plugin this repo does not have.
- **Sequencing against `rename-to-trove`.** It rewrites brand strings in the exact lines phase 2 keys (`Shell.tsx` document title, `pages/*.html` titles, settings copy). Mitigation: archive that change first; this proposal assumes `Trove` as the brand in every catalog entry.

## Migration Plan

Phase order is dependency order, and each phase ends green with a lower baseline count.

```
P0 inventory ─▶ P1 foundation ─▶ P2 shell + high-traffic ─▶ P3 native ─▶ P4 tail + contract
   (docs)        (i18n pkg,        (Shell, Settings,          (menu,       (remaining screens,
                  provider,         media library)            tray,        error code+params,
                  antd locale,                                 dialogs)    formatting, tests,
                  selector, ratchet)                                       selector unlocked)
```

P1 lands the mechanism with only the strings it needs to prove itself, and the English option exists in code but not in Settings. P2 is where the interface becomes usable in English. P3 is independent of P2 and can proceed in parallel once P1 is stable, since it touches no React file. P4 closes coverage, converts the workspace error contract, and removes the last of the baseline; the language selector is exposed in the final commit of P4, together with the CI job that keeps it that way.

No stored data, config schema, or credential changes at any phase. Rolling back any single phase is a text revert, because the catalog is additive until the corresponding literals disappear.
