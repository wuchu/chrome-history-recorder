## MODIFIED Requirements

### Requirement: Trusted application sections

The application SHALL render the trusted application surfaces 媒体库, 下载, 标签, 任务, and 设置 as singleton section views outside the browser tab strip, using the trusted application partition and an app-approved preload.

#### Scenario: Open a section
- **WHEN** the user selects 媒体库, 下载, 标签, 任务, or 设置 in the navigation rail
- **THEN** the application SHALL create or reuse a trusted section view for that destination
- **AND** it SHALL NOT create a browser tab or a separate BrowserWindow

#### Scenario: Section content
- **WHEN** a section view is created
- **THEN** it SHALL use the trusted application partition and the main desktop preload
- **AND** it SHALL NOT be created with untrusted page content preferences

### Requirement: Merged settings section

The 设置 section SHALL render a UI-owned settings page that combines AI settings and desktop settings. The global rail SHALL be the sole application navigation, and the page SHALL NOT offer redundant entry buttons for 媒体库 / AI 设置 / 下载.

#### Scenario: AI settings present
- **WHEN** the user opens 设置
- **THEN** the AI settings (Ollama endpoint/model/language, video capture, appearance, workspace, advanced diagnostics) SHALL be available on the page

#### Scenario: Desktop controls present
- **WHEN** the user opens 设置
- **THEN** the desktop controls (session/profile selection, clear shared login, launch-at-login, backend restart) SHALL be available on the same page

#### Scenario: No console navigation
- **WHEN** the settings page renders
- **THEN** it SHALL NOT render the legacy Options console left navigation or section tabs
- **AND** the global rail SHALL be the sole application navigation

#### Scenario: Theme control
- **WHEN** the user changes the console theme on the settings page
- **THEN** the selected `auto`, `light`, or `dark` mode SHALL be persisted locally
- **AND** the other console sections SHALL apply the same mode

### Requirement: Masonry media library section

The 媒体库 section SHALL render the UI-owned masonry media library surface full-bleed rather than a multi-tab console shell.

#### Scenario: Render the masonry library
- **WHEN** the user opens 媒体库
- **THEN** media SHALL be presented in the masonry/waterfall grid
- **AND** the library SHALL fill the content region without the console shell or its left navigation

#### Scenario: Backend unavailable
- **WHEN** the media library section opens and the backend is unavailable
- **THEN** the section SHALL show an in-app disconnected state with a retry action
- **AND** it SHALL NOT spawn a second BrowserWindow
- **AND** it SHALL NOT fall back to an extension-built Options bundle
