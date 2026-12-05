## Context

The desktop renderer (`packages/ui`) has four independent theme implementations:

- `theme.tsx` → `DesktopTheme`, fixed `darkAlgorithm`, blue `#4f8cff`, used by shell, capture, and omnibox. Backed by `styles/tokens.css` (12 lines, dark only).
- `console/theme.tsx` → `ConsoleThemeProvider`, `auto|light|dark`, `localStorage` key `desktop-console-theme`, `storage` + `BroadcastChannel`, blue `#1677ff`, used by library/tags/tasks/settings. Backed by `--options-*` variables in `styles/console.css`.
- `chat/CopilotApp.tsx` → inline `ConfigProvider`, fixed light warm paper `#2E2A25/#FAF8F3`, backed by `--chat-*` in `chat/styles.css`.
- `console/media/app.module.css` → DevTools-style `--bg-primary` palette with `.lightTheme`/`.darkTheme` classes toggled in `MediaLibrary.tsx`.

About 220 color literals are spread across ten stylesheets, plus `library.css` re-declares the dark tokens. The Electron host creates every UI view in the `persist:ui` partition from `file://` pages (dev server in development), so all renderer windows share one storage area; the main window and chat window are separate `BaseWindow` instances with hard-coded backgrounds (`#181818`, `#F1EDE6`).

Constraints: Ant Design 6; page CSP forbids inline scripts, so theme bootstrapping must work without an inline `<script>`; `AppPreferences` is already persisted by the main process and exposed through `appGetPreferences`.

## Goals / Non-Goals

**Goals:**

- One palette definition (`theme/tokens.ts`) feeding Ant Design and CSS variables for every desktop surface.
- Light/dark/system modes with the existing persistence key, plus `auto → system` migration.
- Consistent switching across shell, capture, omnibox, sections, and chat windows.
- Native window chrome and launch background consistent with the resolved theme.
- A unit test that prevents TS tokens and `global.css` from drifting.

**Non-Goals:**

- Changing the Chrome extension theme system (`chrome.storage` / `dark-mode-support`).
- User-defined palettes, accent pickers, or a token editor.
- Redesigning layout, spacing, or component structure beyond color and the listed overrides.
- Adding an Ant Design `Menu` to the desktop shell; the Menu override is provider-level so it applies wherever a Menu is later used.

## Decisions

### D1. `tokens.ts` is the single source; Ant Design config is derived

`src/theme/tokens.ts` exports:

```ts
type ThemePalette = {
  colorPrimary: string; BgBase: string; BgLayout: string; BgContainer: string;
  BgElevated: string; Border: string; BorderSecondary: string;
  Text: string; TextSecondary: string; TextTertiary: string;
  Success: string; Warning: string; Error: string; Link: string; Info: string;
  TextLightSolid: string;
  fontSize: number; controlHeight: number; borderRadius: number; fontFamily: string;
};
const lightTheme: ThemePalette;
const darkTheme: ThemePalette;
function toAntdTheme(palette: ThemePalette, isDark: boolean): ThemeConfig;
const CSS_VAR_MAP: Record<string, keyof ThemePalette>; // test contract
```

The mapper translates palette fields to antd names (`BgBase → colorBgBase`, `BgLayout → colorBgLayout`, `BgContainer → colorBgContainer`, `BgElevated → colorBgElevated`, `Border → colorBorder`, `BorderSecondary → colorBorderSecondary`, `Text → colorText`, `TextSecondary → colorTextSecondary`, `TextTertiary → colorTextTertiary`, `Success → colorSuccess`, `Warning → colorWarning`, `Error → colorError`, `Link → colorLink`, `Info → colorInfo`, `TextLightSolid → colorTextLightSolid`).

Unspecified values chosen for semantic consistency:

| token | Light | Dark |
| --- | --- | --- |
| BgElevated | `#FAFAF8` | `#262626` |
| BorderSecondary | `#E7E6E3` | `#FFFFFF0F` |
| TextSecondary | `#5E5C57` | `#C9C6BF` |
| Warning | `#B45309` | `#F0A35E` |
| Info | `#2C84DC` | `#7FB4E8` |
| TextLightSolid | `#FFFFFF` | `#1F1F1F` |
| `--brand-tooltip` | `#34322E` | `#F4EEE7` |
| tooltip text | `#F4EEE7` | `#1F1F1F` |

Rationale: keeping palette names independent of antd (`BgBase` vs `colorBgBase`) makes the palette the product-language surface and lets the mapper absorb antd naming changes. `toAntdTheme` may also set `colorPrimaryHover` / `colorPrimaryActive` explicitly if `darkAlgorithm` cannot derive a visible hover from near-white `#F4EEE7`.

### D2. CSS variables mirror the palette; legacy names become aliases

`src/styles/global.css` defines the semantic variables in two blocks (`:root` and `:root[data-theme='dark']`) and aliases every existing variable family to them, so the ~2700 lines of component CSS only need their definition blocks touched:

| Legacy | Alias |
| --- | --- |
| `--bg`, `--options-bg` | `--surface-app` |
| `--panel`, `--options-nav-bg`, `--chat-card` | `--surface-card` |
| `--line`, `--options-nav-border`, `--chat-line` | `--border-default` |
| `--fg`, `--options-strong`, `--chat-ink`, `--text-primary` | `--text-primary` |
| `--muted`, `--options-text`, `--options-meta`, `--text-secondary`, `--chat-muted` | `--text-secondary` / `--text-tertiary` |
| `--accent`, `--accent-color` | `--link` |
| `--danger`, `--error-color` | `--danger` |
| `--success-color`, `--chat-allow` | `--success` |
| `--bg-primary` (media) | `--surface-card` |
| `--bg-secondary`, `--bg-tertiary` (media) | `--surface-card-soft` / `--surface-app` |

Extras beyond the minimum contract: `--primary` (colorPrimary), `--warning`, `--info`, `--border-secondary`, `--surface-layout`, `--shadow-overlay`.

`styles/tokens.css` becomes a thin `@import './global.css'` shim for shell/omnibox, and `console.css` / `chat/styles.css` stop declaring palette blocks. The media module loses `.lightTheme`/`.darkTheme` palettes, and `MediaLibrary.tsx` stops reading `theme.isDark` for a class.

The console's cool blue gradient (`--options-shell-gradient`) is flattened to `var(--surface-app)`; gradients cannot follow both palettes cleanly and conflict with the paper surface.

### D3. One provider, synchronous initial resolution

`src/theme/provider.tsx` replaces both `DesktopTheme` and `ConsoleThemeProvider`, exposing `{ mode, resolved, isDark, systemDark, setMode }`. Initial state is computed synchronously from `localStorage` + `matchMedia` so the first React render already has the right algorithm.

- Mode type: `system | light | dark`; reader maps legacy `auto → system` and rewrites on the next change.
- Storage key stays `desktop-console-theme` to preserve user choices.
- Effects: `prefers-color-scheme` listener, `storage` listener, `BroadcastChannel('desktop-console-theme')` mirror, `documentElement.dataset.theme`, `documentElement.style.colorScheme`.
- `ConfigProvider` receives `toAntdTheme(palette, isDark)` and static `components` overrides.

### D4. Component overrides

- `components.Menu`: transparent item background (including selected/hover), text from `var(--text-primary)` / `var(--text-tertiary)`, active bar from `var(--link)`.
- `components.Tooltip`: `colorBgSpotlight: 'var(--brand-tooltip)'`, `colorTextLightSolid: 'var(--text-tooltip)'`, `fontSize: 12`. Arrow removal cannot be expressed through provider tokens, so `src/components/AppTooltip.tsx` re-exports antd's `Tooltip` with `arrow={false}`; `global.css` also hides `.ant-tooltip-arrow` defensively. Verify the actual antd 6 tooltip class names against the built CSS.
- `components.Popover`: `colorBgElevated: 'var(--surface-card)'`, conditional heavier `boxShadow` for dark.

Passing `var(...)` through component tokens works because antd emits them as CSS values; if a specific component tries to derive a color from one, fall back to a scoped CSS rule in `global.css`.

### D5. First-paint fallback without inline scripts

Because CSP blocks inline scripts and module scripts run after first paint, `global.css` adds:

```css
@media (prefers-color-scheme: dark) {
  :root:not([data-theme]) { /* dark variables */ }
}
:root[data-theme='dark'] { /* dark variables */ }
```

Once the provider writes `data-theme="light"` (explicit light choice on a dark OS), the media block no longer matches. The consistency test parses the media fallback block as well as the explicit dark block to prevent drift between the two.

### D6. Chat unifies rather than keeps a private palette

`--chat-*` variables stay as local aliases so the 743-line chat stylesheet keeps working, but they resolve to global semantics; the chat's existing warm values (`#F1EDE6`, `#FAF8F3`) are close enough to the new light paper (`#EFEFEE`, `#FFFFFF`) that the character is preserved. Dark mode is new and comes from the same block. The inline `ConfigProvider` in `CopilotApp` is deleted.

### D7. Native chrome follows via a theme IPC

Add `themeMode` to `AppPreferences` and a `appSetTheme` IPC accepting `{ mode, resolved }`. The main process persists the mode, sets `nativeTheme.themeSource` (`light` / `dark` / `system`), and applies the matching background to the main window and chat host. On startup, window backgrounds use the persisted mode before any renderer exists, which removes the dark launch flash in light mode and vice versa. Renderer `localStorage` remains the immediate source inside pages; the IPC mirrors it to the host.

### D8. Tests parse authored CSS directly

`packages/ui/test/theme-tokens.test.ts` reads `global.css` with `fs`, extracts the `:root`, `:root[data-theme='dark']`, and media-fallback declarations, and compares each `CSS_VAR_MAP` entry to the palette. Separate assertions cover palette key parity and required base values (`fontSize`, `controlHeight`, `borderRadius`). No jsdom or antd render is needed; visual behavior is verified manually.

### D9. Image-overlay chrome keeps fixed dark-glass literals

`MediaDetail.module.css` (the full-screen lightbox), the masonry tag badge, and the
unselected selection chip sit directly on top of media and deliberately stay dark
glass / white glass in both themes. They are documented exceptions in task 7.5; every
other palette literal in `packages/ui/src` resolves through `global.css`.

## Risks / Trade-offs

- [Ant Design derives states from near-white primary] → checkout hover/active on primary buttons in dark mode; set explicit `colorPrimaryHover/Active` in the mapper if states vanish.
- [CSS `var()` inside antd component tokens may not be resolved by every algorithm path] → verify built CSS; fall back to scoped selectors for Tooltip/Popover.
- [Tooltip brand inversion (cream bubble in dark mode) is a strong visual statement] → values are centralized in `--brand-tooltip`; easy to tone down after review.
- [Duplicated dark block (media fallback + explicit dark) can drift] → the consistency test asserts both.
- [About 220 literals migrated mechanically; status colors (amber/blue profile badges) need contrast checks in light mode] → map to warning/info with alpha backgrounds; manual pass.
- [Shell accent shifts from blue to ink/cream] → intentional brand change; screenshots required before merge.
- [`storage` events across `file://` windows depend on Chromium origin handling] → `BroadcastChannel` remains as a second channel; verify in the packaged app.
- [macOS traffic lights update after renderer boots] → initial `nativeTheme.themeSource` from persisted preferences at app start; no renderer dependency.
- [Extension and desktop palettes diverge] → accepted; extension follows its own spec and can adopt `tokens.ts` later.

## Migration Plan

1. Add `tokens.ts`, `global.css`, and the parity/consistency tests; add `system` with `auto` migration.
2. Rewrite the provider and component overrides; update the settings selector to 跟随系统 / 亮色 / 暗色.
3. Migrate console and media variables; remove the class-based theme switch.
4. Migrate shell, capture, and omnibox; add light-mode overlay shadows.
5. Migrate chat and delete its inline `ConfigProvider`.
6. Add `themeMode` to `AppPreferences`, the theme IPC, and native chrome handling.
7. Verify: `pnpm --filter ui build`, `pnpm test` from the repo root, then `pnpm dev:desktop:ui` across light/system/dark, including omnibox overlay, chat dark, dropdowns, and window backgrounds.

Rollback: revert the change commit. Stored data needs no rollback because `auto` remains readable and unknown values fall back to `system`.

## Open Questions

- Confirm the dark `--brand-tooltip` treatment (warm cream bubble with ink text) against the brand direction; alternative is an elevated charcoal bubble.
- Confirm light `BgElevated: #FAFAF8` for popovers/dropdowns; alternative is pure `#FFFFFF` with shadow separation.
- `borderRadius` drops from 10 (console) to 8 (shared). Confirm this is intended before implementation.
