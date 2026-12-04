# desktop-app-tabs Specification

## Purpose
Trusted application surfaces (媒体库 / 标签 / 任务 / 设置) render as singleton navigation sections
selected from the global rail — not as browser tabs. They use the trusted application
partition/preload, are isolated from web content, and are excluded from AI tab tools and
capture targets. Browser tabs remain page-only.

## Requirements

### Requirement: Trusted application sections

The application SHALL render the trusted application surfaces 媒体库, 标签, 任务, and 设置 as singleton section views outside the browser tab strip, using the trusted application partition and an app-approved preload.

#### Scenario: Open a section
- **WHEN** the user selects 媒体库, 标签, 任务, or 设置 in the navigation rail
- **THEN** the application SHALL create or reuse a trusted section view for that destination
- **AND** it SHALL NOT create a browser tab or a separate BrowserWindow

#### Scenario: Section content
- **WHEN** a section view is created
- **THEN** it SHALL use the trusted application partition and the main desktop preload
- **AND** it SHALL NOT be created with untrusted page content preferences

### Requirement: Section isolation and IPC

Section views SHALL be trusted surfaces but SHALL remain isolated from web page content. Only section views and the chrome UI SHALL receive trusted IPC and application broadcasts.

#### Scenario: Trusted section IPC
- **WHEN** a section view calls an exposed application IPC method
- **THEN** the main process SHALL validate the sender as a section view or trusted chrome view

#### Scenario: Web page attempts app access
- **WHEN** untrusted page content attempts to use an app-only IPC method
- **THEN** the call SHALL be rejected

#### Scenario: Broadcast delivery
- **WHEN** the backend or capture state changes
- **THEN** section views that need live data SHALL receive the documented broadcast channels

### Requirement: Singleton sections

Each destination SHALL map to exactly one section view. Selecting an already-created destination SHALL show its existing view rather than creating a duplicate.

#### Scenario: Reopen the media library
- **WHEN** 媒体库 has been opened before and the user selects it again
- **THEN** the existing section view SHALL be shown
- **AND** no second media-library view SHALL be created

#### Scenario: Independent destinations
- **WHEN** 媒体库 and 设置 have both been opened
- **THEN** they SHALL be separate views with independent state

### Requirement: Section navigation behavior

Sections SHALL NOT participate in the browser tab model or the address bar.

#### Scenario: Section is active
- **WHEN** a section destination is active
- **THEN** it SHALL NOT appear in the page-tab strip or the browser tab model
- **AND** the address bar and page-history controls SHALL NOT be shown
- **AND** a URL entered elsewhere SHALL open a page tab in Home rather than navigating the section

#### Scenario: Section reload
- **WHEN** a section view is reloaded
- **THEN** it SHALL reload without losing its route

### Requirement: Section lifecycle and protection

Section views SHALL remain alive while detached, SHALL be destroyed only on application shutdown, and SHALL NOT be closable through browser tab actions or Copilot tools.

#### Scenario: Section stays alive
- **WHEN** the user switches away from a section destination
- **THEN** its view SHALL remain alive while detached
- **AND** returning to it SHALL NOT reload it

#### Scenario: Copilot tab tools
- **WHEN** Copilot lists or controls browser tabs
- **THEN** section views SHALL be excluded from its tab list and SHALL NOT be closable/activatable through AI tools

#### Scenario: Capture targets
- **WHEN** capture or page tools resolve a target
- **THEN** section views SHALL NOT be valid targets

### Requirement: Merged settings section

The 设置 section SHALL render a UI-owned settings page that combines AI settings and desktop settings. The global rail SHALL be the sole application navigation, and the page SHALL NOT offer redundant entry buttons for 媒体库 / AI 设置.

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

The 媒体库 section SHALL render the UI-owned masonry media library surface with the uniform section page inset rather than a multi-tab console shell.

#### Scenario: Render the masonry library
- **WHEN** the user opens 媒体库
- **THEN** media SHALL be presented in the masonry/waterfall grid
- **AND** the library SHALL fill the content region inside the 6px section inset without the console shell or its left navigation

#### Scenario: Backend unavailable
- **WHEN** the media library section opens and the backend is unavailable
- **THEN** the section SHALL show an in-app disconnected state with a retry action
- **AND** it SHALL NOT spawn a second BrowserWindow
- **AND** it SHALL NOT fall back to an extension-built Options bundle

### Requirement: Section restoration

Browser session restore SHALL preserve page tabs only; section views SHALL be recreated on demand and the active destination SHALL restore from navigation preferences.

#### Scenario: Restart with sections open
- **WHEN** the application restarts after 媒体库 or 设置 was the active destination
- **THEN** only page tabs SHALL restore into Home
- **AND** the active destination SHALL restore from preferences and its section view SHALL be created on demand
