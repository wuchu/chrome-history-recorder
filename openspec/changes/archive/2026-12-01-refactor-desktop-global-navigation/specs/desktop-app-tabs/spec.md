## REMOVED Requirements

### Requirement: Trusted app tabs

**Reason**: Replaced by trusted application sections rendered outside the browser tab strip; the app-tab kind no longer exists.
**Migration**: Open 媒体库 / 下载 / 设置 through the global navigation rail; they appear as singleton section views, not browser tabs.

### Requirement: App tab isolation and IPC

**Reason**: The trust boundary moves from app tabs to section views.
**Migration**: Section views use the same trusted app partition/preload and are validated as trusted senders; web pages remain rejected.

### Requirement: Singleton app routes

**Reason**: Section destinations are inherently singleton and are selected, not opened as tabs.
**Migration**: Selecting a destination reuses its existing section view; there is no duplicate.

### Requirement: App tab navigation behavior

**Reason**: Non-Home destinations no longer expose an address bar or browser navigation controls at all.
**Migration**: The browser and its address bar live only in Home; sections own their internal controls.

### Requirement: App tab lifecycle and protection

**Reason**: Sections are not closable tabs and are not part of `BrowserTabModel`.
**Migration**: Sections stay alive while detached and are excluded from Copilot tab tools and capture targets.

### Requirement: BrowserWindow removal

**Reason**: Restated for sections instead of app tabs.
**Migration**: Requests to open the media library, settings, or downloads activate the corresponding section; no secondary `BrowserWindow` is created.

### Requirement: App tab restoration

**Reason**: App-tab state was never persisted; restoration is now page tabs plus active destination.
**Migration**: Browser session restore keeps page tabs in Home; the active destination and rail state restore from preferences; sections are recreated on demand.

## ADDED Requirements

### Requirement: Trusted application sections

The application SHALL render the trusted application surfaces 媒体库, 下载, and 设置 as singleton section views outside the browser tab strip, using the trusted application partition and an app-approved preload.

#### Scenario: Open a section
- **WHEN** the user selects 媒体库, 下载, or 设置 in the navigation rail
- **THEN** the application SHALL create or reuse a trusted section view for that destination
- **AND** it SHALL NOT create a browser tab or a separate BrowserWindow

#### Scenario: Section content
- **WHEN** a section view is created
- **THEN** it SHALL use the trusted application partition and an app-approved preload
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

The 设置 section SHALL present AI settings and desktop settings on a single page. The embedded Options console SHALL NOT render its own left navigation, and the desktop settings page SHALL NOT offer redundant entry buttons for 媒体库 / AI 设置 / 下载.

#### Scenario: AI settings present
- **WHEN** the user opens 设置
- **THEN** the AI settings (Ollama endpoint/model/language, video capture, appearance, workspace, advanced diagnostics) SHALL be available on the page

#### Scenario: Desktop controls present
- **WHEN** the user opens 设置
- **THEN** the desktop controls (session/profile selection, clear shared login, launch-at-login, backend restart) SHALL be available on the same page

#### Scenario: No console navigation
- **WHEN** the Options console is embedded as a section
- **THEN** its own left navigation menu SHALL NOT be rendered
- **AND** the global rail SHALL be the sole application navigation

### Requirement: Masonry media library section

The 媒体库 section SHALL render the masonry media library surface full-bleed rather than the multi-tab Options console shell.

#### Scenario: Render the masonry library
- **WHEN** the user opens 媒体库
- **THEN** media SHALL be presented in the masonry/waterfall grid
- **AND** the library SHALL fill the content region without the console shell or its left navigation

#### Scenario: Library bundle unavailable
- **WHEN** the built library surface is missing
- **THEN** the application SHALL show an in-app fallback library within the section
- **AND** it SHALL NOT spawn a second BrowserWindow

### Requirement: Section restoration

Browser session restore SHALL preserve page tabs only; section views SHALL be recreated on demand and the active destination SHALL restore from navigation preferences.

#### Scenario: Restart with sections open
- **WHEN** the application restarts after 媒体库 or 设置 was the active destination
- **THEN** only page tabs SHALL restore into Home
- **AND** the active destination SHALL restore from preferences and its section view SHALL be created on demand
