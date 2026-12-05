# desktop-theme-system Specification

## Purpose
TBD - created by archiving change unify-desktop-theme. Update Purpose after archive.
## Requirements
### Requirement: Dual-theme palette parity

The `ui` package SHALL define a `lightTheme` and a `darkTheme` palette in `src/theme/tokens.ts` with an identical field set and naming: `colorPrimary`, `BgBase`, `BgLayout`, `BgContainer`, `BgElevated`, `Border`, `BorderSecondary`, `Text`, `TextSecondary`, `TextTertiary`, `Success`, `Warning`, `Error`, `Link`, `Info`, `TextLightSolid`, `fontSize`, `controlHeight`, `borderRadius`, and `fontFamily`.

#### Scenario: Field parity
- **WHEN** a developer compares the keys of `lightTheme` and `darkTheme`
- **THEN** both palettes SHALL expose exactly the same keys
- **AND** a unit test SHALL fail if either palette gains, loses, or renames a field

#### Scenario: Light palette values
- **WHEN** the light palette is inspected
- **THEN** `colorPrimary` SHALL be `#34322E`, `BgBase` and `BgLayout` `#EFEFEE`, `BgContainer` `#FFFFFF`, `Border` `#D8D7D4`, `Text` `#34322E`, `TextTertiary` `#73726C`, `Error` `#DC2626`, and `Link` `#2C84DC`
- **AND** `Success` SHALL be `#48B96C`

#### Scenario: Dark palette values
- **WHEN** the dark palette is inspected
- **THEN** `colorPrimary` SHALL be `#F4EEE7`, `BgBase` and `BgContainer` `#1F1F1F`, `BgLayout` `#2A2A2A`, `BgElevated` `#262626`, `Border` `#FFFFFF1A`, `BorderSecondary` `#FFFFFF0F`, `Text` `#F4EEE7`, `TextTertiary` `#A8A6A0`, `Error` `#FF6B6B`, and `Link` `#E9C7AA`
- **AND** `Success` SHALL be `#48B96C`

#### Scenario: Shared base scale
- **WHEN** either palette is applied
- **THEN** `fontSize` SHALL be `14`, `controlHeight` `32`, and `borderRadius` `8`
- **AND** `fontFamily` SHALL be the system font stack

### Requirement: Ant Design theme configuration

The desktop SHALL configure Ant Design through one `ConfigProvider` fed by the active palette.

#### Scenario: Algorithm selection
- **WHEN** the resolved theme is light
- **THEN** the provider SHALL use `theme.defaultAlgorithm`
- **WHEN** the resolved theme is dark
- **THEN** the provider SHALL use `theme.darkAlgorithm`

#### Scenario: Token mapping
- **WHEN** the provider builds its theme configuration
- **THEN** every palette field SHALL map to its Ant Design token counterpart, including `colorBgBase`, `colorBgLayout`, `colorBgContainer`, `colorBgElevated`, `colorBorder`, `colorBorderSecondary`, `colorText`, `colorTextSecondary`, `colorTextTertiary`, `colorSuccess`, `colorWarning`, `colorError`, `colorLink`, `colorInfo`, and `colorTextLightSolid`
- **AND** no desktop entry SHALL declare its own inline palette overrides

### Requirement: Semantic CSS variable contract

The `ui` package SHALL define semantic CSS variables in `src/styles/global.css` that mirror the active palette.

#### Scenario: Light variables
- **WHEN** the document has no `data-theme="dark"` attribute
- **THEN** `:root` SHALL define `--surface-app` from `BgBase`, `--surface-card` from `BgContainer`, `--surface-card-soft` from `BgElevated`, `--border-default` from `Border`, `--border-secondary` from `BorderSecondary`, `--text-primary` from `Text`, `--text-secondary` from `TextSecondary`, `--text-tertiary` from `TextTertiary`, `--danger` from `Error`, `--success` from `Success`, and `--link` from `Link`

#### Scenario: Dark variables
- **WHEN** the document root has `data-theme="dark"`
- **THEN** `:root[data-theme='dark']` SHALL redefine every semantic variable from the dark palette
- **AND** `--surface-app` SHALL be `#1F1F1F` and `--surface-card-soft` `#262626`

#### Scenario: Interaction and motion variables
- **WHEN** either theme block is inspected
- **THEN** it SHALL also define `--interactive-hover`, `--selection-bg`, `--brand-tooltip`, `--motion-duration-fast`, `--motion-duration-base`, `--motion-duration-slow`, and `--motion-ease-standard`

#### Scenario: Brand tooltip
- **WHEN** a tooltip renders
- **THEN** its background SHALL resolve from `var(--brand-tooltip)`
- **AND** the light theme SHALL set `--brand-tooltip` to the ink surface and the dark theme to the warm cream surface

### Requirement: Theme mode preference

The desktop SHALL support `system`, `light`, and `dark` theme modes persisted in `localStorage` under the shared desktop theme key.

#### Scenario: Persist a mode
- **WHEN** the user selects 跟随系统, 亮色, or 暗色 in 设置
- **THEN** the mode SHALL be written to `localStorage` immediately
- **AND** a reload SHALL restore the selected mode

#### Scenario: Migrate the legacy value
- **WHEN** the stored value is the legacy `auto`
- **THEN** it SHALL be treated as `system`
- **AND** the next write SHALL persist `system`

### Requirement: System theme following

In `system` mode the resolved theme SHALL follow `prefers-color-scheme`.

#### Scenario: Initial resolution
- **WHEN** the saved mode is `system`
- **THEN** the resolved theme SHALL use the current `prefers-color-scheme` value

#### Scenario: Live system change
- **WHEN** the operating system theme changes while the mode is `system`
- **THEN** every open desktop surface SHALL update immediately without a reload

### Requirement: Cross-window theme synchronization

Theme changes SHALL propagate to every open desktop renderer window.

#### Scenario: Storage event propagation
- **WHEN** one renderer window changes the theme mode
- **THEN** every other renderer window SHALL receive the change through the `storage` event and re-render with the new mode
- **AND** a `BroadcastChannel` message SHALL be used as an additional channel when available

#### Scenario: Multiple surfaces stay consistent
- **WHEN** the theme changes from 设置 while the shell and chat windows are open
- **THEN** the shell, chat, and every section SHALL converge on the same resolved theme

### Requirement: Document theme attributes and first-paint fallback

Each desktop document SHALL expose the resolved theme to CSS without a light flash.

#### Scenario: Apply document attributes
- **WHEN** the resolved theme changes
- **THEN** `document.documentElement` SHALL receive `data-theme="light"` or `data-theme="dark"`
- **AND** its `color-scheme` SHALL match the resolved theme

#### Scenario: No first-paint flash
- **WHEN** the operating system prefers dark and the document loads before the theme bundle runs
- **THEN** the CSS SHALL apply dark variables through a `prefers-color-scheme` fallback scoped away from an explicit `data-theme` attribute
- **AND** an explicit light choice SHALL override that fallback once resolved

### Requirement: Component-level theme overrides

The shared provider SHALL override the desktop Ant Design components that do not follow the palette by default.

#### Scenario: Menu
- **WHEN** an Ant Design `Menu` renders
- **THEN** its background SHALL be transparent
- **AND** its item, hover, selected, and text colors SHALL resolve from the semantic CSS variables rather than hard-coded values

#### Scenario: Tooltip
- **WHEN** a tooltip renders
- **THEN** it SHALL render without an arrow at `12px` font size
- **AND** its background SHALL use `var(--brand-tooltip)`

#### Scenario: Popover
- **WHEN** a popover renders
- **THEN** its background SHALL use `var(--surface-card)`
- **AND** its shadow SHALL be heavier in the dark theme than in the light theme

### Requirement: Token and CSS variable consistency test

The `ui` test suite SHALL verify that the TypeScript tokens and the authored CSS variables agree.

#### Scenario: Consistency check
- **WHEN** `pnpm test` runs
- **THEN** a test SHALL read `src/styles/global.css`
- **AND** for both `:root` and `:root[data-theme='dark']` it SHALL assert that every mapped CSS variable equals the corresponding value from `lightTheme` or `darkTheme`

#### Scenario: Drift detection
- **WHEN** a palette value changes without the matching CSS variable update, or a mapped variable is missing
- **THEN** the test SHALL fail and name the mismatched variable

### Requirement: Native window chrome follows the theme

The Electron host SHALL keep native window chrome consistent with the resolved renderer theme.

#### Scenario: Window background
- **WHEN** the resolved theme is light or dark
- **THEN** the main, chat, capture, and section windows SHALL set a `backgroundColor` matching that theme's `BgBase` or `BgLayout`
- **AND** a launch in dark mode SHALL NOT flash a light background before the renderer paints

#### Scenario: Native controls
- **WHEN** the resolved theme changes
- **THEN** the host SHALL update `nativeTheme.themeSource` to the matching light or dark value, or `system` in system mode
- **AND** macOS window controls SHALL render in the matching appearance

