## MODIFIED Requirements

### Requirement: Console theme modes

The desktop console SHALL support `auto`, `light`, and `dark` theme modes, persisted locally and shared across all console sections.

#### Scenario: Persist the selected mode
- **WHEN** the user selects a theme mode in 设置
- **THEN** the mode SHALL be stored under one console theme key in `localStorage`
- **AND** 媒体库, 标签, 任务, and 设置 SHALL apply the same mode

#### Scenario: Follow the system in auto mode
- **WHEN** the saved mode is `auto`
- **THEN** each console section SHALL follow `prefers-color-scheme`
- **AND** it SHALL update immediately when the system theme changes

#### Scenario: Apply theme to Ant Design and page styles
- **WHEN** a console section renders in light or dark mode
- **THEN** it SHALL pass the matching Ant Design algorithm to `ConfigProvider`
- **AND** it SHALL set a matching `data-theme` value on the document so the console CSS variables resolve

#### Scenario: Home shell remains dark
- **WHEN** the console is in light mode
- **THEN** the Home shell SHALL keep the existing dark desktop theme
- **AND** the console SHALL NOT restyle browser chrome in this change
