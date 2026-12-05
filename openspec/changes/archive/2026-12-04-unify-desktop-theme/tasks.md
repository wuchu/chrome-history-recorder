## 1. Theme tokens and CSS foundation

- [x] 1.1 Create `packages/ui/src/theme/tokens.ts` with the `ThemePalette` type and `lightTheme` / `darkTheme` palettes using the specified values and identical key sets
- [x] 1.2 Add `toAntdTheme(palette, isDark)` mapping every palette field to its antd token and selecting `defaultAlgorithm` / `darkAlgorithm`; set explicit `colorPrimaryHover` / `colorPrimaryActive` if the near-white dark primary washes out
- [x] 1.3 Add the exported `CSS_VAR_MAP` mapping semantic variable names to palette keys
- [x] 1.4 Create `packages/ui/src/styles/global.css` with the light `:root` block: semantic variables, legacy aliases, `--brand-tooltip`, `--interactive-hover`, `--selection-bg`, shadow, and motion variables
- [x] 1.5 Add the `:root[data-theme='dark']` block and the `@media (prefers-color-scheme: dark) :root:not([data-theme])` first-paint fallback with identical dark declarations
- [x] 1.6 Reduce `styles/tokens.css` to an `@import './global.css'` shim and remove the duplicated palette block from `styles/library.css`
- [x] 1.7 Add `packages/ui/test/theme-tokens.test.ts` asserting palette key parity, the required base values, and both palettes' specified colors
- [x] 1.8 Extend the test to read `global.css` and assert each `CSS_VAR_MAP` entry matches the light block, the explicit dark block, and the media fallback block

## 2. Theme mode and provider

- [x] 2.1 Update `console/theme-mode.ts` to `system | light | dark`, map legacy `auto → system` on read, and keep `resolveIsDark`
- [x] 2.2 Create `packages/ui/src/theme/provider.tsx` exposing `{ mode, isDark, systemDark, setMode }` with synchronous initial resolution from `localStorage` and `matchMedia`
- [x] 2.3 Add effects for the `prefers-color-scheme` listener, `storage` listener, `BroadcastChannel` mirror, `documentElement.dataset.theme`, and `documentElement.style.colorScheme`
- [x] 2.4 Wrap children in one `ConfigProvider` using `toAntdTheme`, including the Menu, Tooltip, and Popover component overrides
- [x] 2.5 Add `packages/ui/src/components/AppTooltip.tsx` re-exporting antd `Tooltip` with `arrow={false}`, and add defensive tooltip CSS (`font-size: 12px`, `background: var(--brand-tooltip)`, hidden arrow)
- [x] 2.6 Replace `DesktopTheme` in `shell/main.tsx`, `capture/main.tsx`, and `omnibox/main.tsx` with the shared provider; keep omnibox rendering transparent
- [x] 2.7 Replace `ConsoleThemeProvider` usage in `ConsolePage.tsx` and re-export the new hook for `MediaLibrary` and `SettingsPage`
- [x] 2.8 Update the 设置 外观 selector to 跟随系统 / 亮色 / 暗色 and confirm the stored value migrates from `auto`

## 3. Console and media library migration

- [x] 3.1 Remove the palette blocks from `styles/console.css`, resolve `--options-*` from the semantic variables, and flatten `--options-shell-gradient` to `var(--surface-app)`
- [x] 3.2 Replace the palette in `console/media/app.module.css` with semantic variables and delete the `.lightTheme` / `.darkTheme` blocks
- [x] 3.3 Remove the `themeClass` usage in `MediaLibrary.tsx` and the now-unused `useConsoleTheme` call if it only served theming
- [x] 3.4 Sweep remaining color literals in console/media CSS (hover rows, video placeholders, scrollbars, overlays) onto semantic variables
- [x] 3.5 Verify library, tags, tasks, and settings in light and dark, including the masonry grid, detail drawer, dropdowns, and modals

## 4. Shell, capture, and omnibox migration

- [x] 4.1 Map `styles/shell.css` literals (title bar, toolbar, address bar, tabs, rail, panels, overlays, menus) onto semantic variables and shadow variables
- [x] 4.2 Map the profile/status badges to `--warning` / `--info` with alpha backgrounds and confirm contrast in light mode
- [x] 4.3 Migrate capture panel styles to the shared variables
- [x] 4.4 Update `omnibox/styles.css` to use a theme-aware overlay shadow and verify the light overlay on a light page
- [x] 4.5 Verify the shell in light, system, and dark: chrome, tab strip, find bar, modals, and the docked chat seam

## 5. Chat migration

- [x] 5.1 Point `--chat-*` in `chat/styles.css` at the semantic variables and add dark-specific adjustments (borders, approval colors, code blocks, focus rings)
- [x] 5.2 Move `chat/page.css` background and text onto the semantic variables
- [x] 5.3 Remove the inline `ConfigProvider` palette from `CopilotApp.tsx` and rely on the shared provider; keep `button={{ autoInsertSpace: false }}`
- [x] 5.4 Verify chat light/dark: header, history drawer, messages, tool timeline, approval card, composer, and the empty state

## 6. Native window chrome

- [x] 6.1 Add `themeMode` to `AppPreferences` in `packages/desktop/src/ipc/contract.ts` and its default in `main.ts`
- [x] 6.2 Add the `appSetTheme` IPC channel, preload method, `ui/src/bridge/types.ts` declaration, and the `global.d.ts` surface
- [x] 6.3 In the main process, persist the mode, set `nativeTheme.themeSource`, and apply the resolved background to the main window and chat host
- [x] 6.4 Call the IPC from the provider whenever the resolved theme or mode changes
- [x] 6.5 Verify cold launch in light mode does not flash dark, cold launch in dark does not flash light, and macOS window controls match the theme

## 7. Verification and cleanup

- [x] 7.1 Run `pnpm --filter ui build` and fix TypeScript or Vite issues
- [x] 7.2 Run `pnpm test` from the repo root and confirm the new theme tests pass
- [x] 7.3 Run `pnpm lint` and `pnpm format:check`, fixing violations
- [x] 7.4 Run `pnpm dev:desktop:ui` and walk the full matrix (system / light / dark) across all surfaces, recording screenshots of the shell, console, omnibox, and chat
- [x] 7.5 Grep `packages/ui/src` for remaining palette hex literals and either map them to variables or document why they are intentional
- [x] 7.6 Confirm `packages/extension` is untouched and still builds with its existing theme behavior
