## MODIFIED Requirements

### Requirement: Settings configuration tabs

The 设置 section SHALL organize its configuration surfaces into an in-section tab bar instead of a single scrolling card stack. The tab bar SHALL contain five tabs — 通用, AI, 捕获, 存储与数据, and 诊断 — and SHALL select 通用 by default. Each existing configuration surface SHALL appear in exactly one tab:

- 通用: desktop controls (session, launch at login, search engine, history, backend) and appearance/theme.
- AI: an inner sub-tab bar described below; no AI card SHALL render outside it.
- 捕获: video capture settings and advanced video capture settings.
- 存储与数据: data/profile information, workspace summary, storage workspace path, and media index maintenance.
- 诊断: service status.

The AI tab SHALL provide five sub-tabs — 提供商, 助手, 工具, 技能, and Ollama 视觉 — and SHALL select 提供商 by default. Each AI surface SHALL appear in exactly one sub-tab:

- 提供商: AI provider list, provider form, default/test/delete actions.
- 助手: chat personality and AI working directory (including the AGENTS.md hint).
- 工具: the preset tool catalog grouped by category with per-tool enable switches and a restore-all action.
- 技能: the skill catalog, diagnostics, import, delete, and per-skill enable switches.
- Ollama 视觉: Ollama status, endpoint, vision model, output language, and chat concurrency.

Both tab bars SHALL be in-section organization mechanisms and SHALL NOT replace or duplicate the global rail as section-level navigation. 工具 SHALL NOT be a rail destination. Inactive tabs and sub-tabs SHALL NOT render their contents until first selected, and a previously visited tab or sub-tab SHALL remain mounted across switches so unsaved drafts and form state are preserved. Both bars SHALL expose stable test identifiers for the bar, each tab, and each pane.

#### Scenario: Default tab on entry

- **WHEN** the user opens 设置
- **THEN** 通用 SHALL be the selected tab
- **AND** the 桌面 and 外观 cards SHALL be visible
- **AND** no other tab's cards SHALL be visible

#### Scenario: Switch between configuration tabs

- **WHEN** the user selects the AI tab
- **THEN** the 提供商 sub-tab SHALL be selected
- **AND** the provider card SHALL be visible
- **AND** the previously visible 通用 cards SHALL be hidden

#### Scenario: AI sub-tab mapping

- **WHEN** the user selects 助手, 工具, 技能, or Ollama 视觉
- **THEN** 助手 SHALL show the personality and working-directory cards
- **AND** 工具 SHALL show the tool catalog cards
- **AND** 技能 SHALL show the skill catalog, diagnostics, and import controls
- **AND** Ollama 视觉 SHALL show the Ollama cards

#### Scenario: Drafts survive tab switches

- **WHEN** the user edits an unsaved draft in one tab or AI sub-tab and switches away and back
- **THEN** the draft value SHALL remain in the form
- **AND** the pane SHALL NOT have been remounted or reset

#### Scenario: Global navigation remains unchanged

- **WHEN** the settings tabs are rendered
- **THEN** the global rail SHALL remain the only section-level navigation
- **AND** the rail SHALL contain 首页, 媒体库, 标签, 任务, 自动任务, and 设置
- **AND** activating a settings tab or AI sub-tab SHALL NOT change the active rail section

#### Scenario: Inactive tabs defer rendering

- **WHEN** 设置 is opened and only 通用 has been visited
- **THEN** AI, 捕获, 存储与数据, and 诊断 tab contents SHALL NOT render or fetch
- **AND** selecting a tab for the first time SHALL render its contents
- **AND** unvisited AI sub-tabs SHALL NOT render or fetch until selected
