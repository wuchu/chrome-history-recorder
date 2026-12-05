## MODIFIED Requirements

### Requirement: Console theme modes

The desktop console SHALL support `system`, `light`, and `dark` theme modes, persisted locally and shared across all desktop surfaces.

#### Scenario: Persist the selected mode
- **WHEN** the user selects a theme mode in 设置
- **THEN** the mode SHALL be stored under one desktop theme key in `localStorage`
- **AND** 媒体库, 标签, 任务, and 设置 SHALL apply the same mode
- **AND** 设置 SHALL offer 跟随系统, 亮色, and 暗色

#### Scenario: Migrate the legacy mode
- **WHEN** the stored mode is the legacy `auto` value
- **THEN** the console SHALL resolve and display it as `system`
- **AND** a subsequent change SHALL persist the new mode value

#### Scenario: Follow the system in system mode
- **WHEN** the saved mode is `system`
- **THEN** each console section SHALL follow `prefers-color-scheme`
- **AND** it SHALL update immediately when the system theme changes

#### Scenario: Apply theme to Ant Design and page styles
- **WHEN** a console section renders in light or dark mode
- **THEN** it SHALL receive the matching Ant Design algorithm and palette from the shared desktop theme provider
- **AND** it SHALL set a matching `data-theme` value and `color-scheme` on the document
- **AND** its CSS SHALL resolve from the shared semantic variables rather than a console-private palette

#### Scenario: All desktop surfaces share the mode
- **WHEN** the console is in light or dark mode
- **THEN** the Home shell, capture panel, omnibox overlay, and chat SHALL apply the same resolved mode
- **AND** the console SHALL NOT assume a fixed dark chrome
