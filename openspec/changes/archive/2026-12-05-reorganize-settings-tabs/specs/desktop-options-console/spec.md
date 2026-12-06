## ADDED Requirements

### Requirement: Settings configuration tabs

The 设置 section SHALL organize its configuration surfaces into an in-section tab bar instead of a single scrolling card stack. The tab bar SHALL contain five tabs — 通用, AI, 捕获, 存储与数据, and 诊断 — and SHALL select 通用 by default. Each existing configuration surface SHALL appear in exactly one tab:

- 通用: desktop controls (session, launch at login, search engine, history, backend) and appearance/theme.
- AI: AI providers, chat personality, AI working directory, and Ollama settings.
- 捕获: video capture settings and advanced video capture settings.
- 存储与数据: data/profile information, workspace summary, storage workspace path, and media index maintenance.
- 诊断: service status.

The tab bar SHALL be an in-section organization mechanism and SHALL NOT replace or duplicate the global rail as section-level navigation. Inactive tabs SHALL NOT render their contents until first selected, and a previously visited tab SHALL remain mounted across tab switches so unsaved drafts and form state are preserved. The tab bar SHALL expose stable test identifiers for the tab bar, each tab, and each pane.

#### Scenario: Default tab on entry
- **WHEN** the user opens 设置
- **THEN** 通用 SHALL be the selected tab
- **AND** the 桌面 and 外观 cards SHALL be visible
- **AND** no other tab's cards SHALL be visible

#### Scenario: Switch between configuration tabs
- **WHEN** the user selects the AI tab
- **THEN** the AI providers, chat personality, AI working directory, and Ollama cards SHALL be visible
- **AND** the previously visible 通用 cards SHALL be hidden

#### Scenario: Tab contents follow the defined mapping
- **WHEN** the user selects 捕获, 存储与数据, or 诊断
- **THEN** 捕获 SHALL show the basic and advanced video capture cards
- **AND** 存储与数据 SHALL show data/profile, workspace, storage workspace, and media index cards
- **AND** 诊断 SHALL show the service status card

#### Scenario: Drafts survive tab switches
- **WHEN** the user edits an unsaved draft in one tab and switches to another tab and back
- **THEN** the draft value SHALL remain in the form
- **AND** the pane SHALL NOT have been remounted or reset

#### Scenario: Global navigation remains unchanged
- **WHEN** the settings tabs are rendered
- **THEN** the global rail SHALL remain the only section-level navigation
- **AND** the settings tabs SHALL NOT navigate between 媒体库, 标签, 任务, and 设置
- **AND** activating a settings tab SHALL NOT change the active rail section

#### Scenario: Inactive tabs defer rendering
- **WHEN** 设置 is opened and only 通用 has been visited
- **THEN** AI, 捕获, 存储与数据, and 诊断 tab contents SHALL NOT render or fetch
- **AND** selecting a tab for the first time SHALL render its contents

#### Scenario: Stable test identifiers
- **WHEN** tests inspect the settings surface
- **THEN** the tab bar, each tab trigger, and each pane SHALL expose stable `data-testid` values keyed by `general`, `ai`, `capture`, `storage`, and `diagnostics`
- **AND** existing card-level identifiers such as `ai-provider-list` SHALL remain available
