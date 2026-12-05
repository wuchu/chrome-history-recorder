## Why

The desktop renderer currently ships four unrelated theming worlds: a fixed-dark shell/capture (`DesktopTheme`, cool blue `#4f8cff`), a light/dark console with its own blue `#1677ff`, a permanently light warm-paper chat, and a media module with a third palette toggled by a `.darkTheme` class. Roughly 220 color literals and four naming schemes (`--panel`, `--options-*`, `--bg-primary`, `--chat-*`) drift independently, so a theme change cannot be applied consistently and new surfaces have no shared contract to build against.

This change establishes one warm-neutral light/dark palette as the single source of truth for every desktop surface, driven by Ant Design tokens and mirrored into semantic CSS variables.

## What Changes

- Add `packages/ui/src/theme/tokens.ts` with `lightTheme` / `darkTheme` palettes that share an identical field set, an Ant Design `ThemeConfig` mapper, and a TS→CSS variable map.
- Add `packages/ui/src/styles/global.css` defining semantic CSS variables under `:root` (light), a `prefers-color-scheme` fallback for the first paint, and `:root[data-theme='dark']`.
- Replace `ConsoleThemeProvider` / `DesktopTheme` with one `ThemeProvider` used by every desktop entry (shell, capture, omnibox, sections, chat), switching `defaultAlgorithm` / `darkAlgorithm` and applying `data-theme` plus `color-scheme`.
- **BREAKING** Change the persisted theme mode from `auto|light|dark` to `system|light|dark`; existing `auto` values are migrated to `system` on read.
- Sync the resolved theme across renderer windows via the `storage` event (BroadcastChannel retained as a fallback) and follow `prefers-color-scheme` while in `system` mode.
- Add global component overrides: `Menu` transparent with token-driven colors, `Tooltip` arrow-less at 12px using `var(--brand-tooltip)`, `Popover` on `--surface-card` with a heavier dark-mode shadow.
- Migrate console, media-library, shell, capture, omnibox, and chat CSS to the semantic variables by aliasing the legacy names, removing the media `.darkTheme`/`.lightTheme` class switch.
- Notify the Electron main process of the resolved theme so `nativeTheme.themeSource` and window `backgroundColor` follow it (no light-on-dark launch flash, matching macOS window controls).
- Add a unit test asserting palette field parity and that every mapped CSS variable in `global.css` matches the TS tokens.
- Leave the Chrome extension (`packages/extension`) on its existing `chrome.storage` + `dark-mode-support` behavior; this change is desktop-only.

## Capabilities

### New Capabilities

- `desktop-theme-system`: Unified light/dark palette, semantic CSS variable contract, theme provider with `system` following, local persistence, cross-window synchronization, Ant Design algorithm switching, and Menu/Tooltip/Popover overrides across all desktop renderer surfaces.

### Modified Capabilities

- `desktop-ui-package`: The Ant Design theming requirement changes from "chrome/section/capture fixed dark + chat independent warm paper" to "all desktop surfaces share one switchable light/dark palette".
- `desktop-options-console`: Console theme modes become `system|light|dark` (with `auto` migration), apply across every console section through the shared palette, and expose the system option in 设置.
- `desktop-chat-surface`: The chat surface keeps its paper character through the unified light palette but now also supports dark mode instead of a fixed independent warm theme.

## Impact

- `packages/ui/src/theme/tokens.ts` (new), `styles/global.css` (new), `styles/tokens.css`, `styles/console.css`, `styles/shell.css`, `styles/library.css`, `chat/styles.css`, `chat/page.css`, `omnibox/styles.css`, `console/media/app.module.css`, `console/media/*.module.css`.
- `packages/ui/src/console/theme.tsx`, `console/theme-mode.ts`, `theme.tsx`, all entry `main.tsx` files, `chat/CopilotApp.tsx`, `sections/settings/SettingsPage.tsx`.
- `packages/ui/test/` gains theme token tests.
- `packages/desktop/src/main.ts` (window `backgroundColor`, `nativeTheme`, theme IPC) and the preload bridge contract.
- No backend, storage, or dependency changes. Extension behavior is unchanged.
