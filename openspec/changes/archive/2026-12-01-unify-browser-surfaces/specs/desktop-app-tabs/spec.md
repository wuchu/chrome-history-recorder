## ADDED Requirements

### Requirement: Trusted app tabs

The application SHALL render trusted application pages in the same tab strip as web pages using a distinct app-tab kind. Initial app tabs SHALL cover 媒体库, 设置, and 下载.

#### Scenario: Open an app tab
- **WHEN** the user opens 媒体库, 设置, or 下载
- **THEN** the application SHALL create or focus a trusted app tab in the browser tab strip
- **AND** it SHALL NOT open a separate BrowserWindow

#### Scenario: App tab content
- **WHEN** an app tab is created
- **THEN** it SHALL use the trusted application partition and an app-approved preload
- **AND** it SHALL NOT be created with untrusted page content preferences

### Requirement: App tab isolation and IPC

App tabs SHALL be trusted surfaces but SHALL remain isolated from web page content. Only app tabs and the chrome UI SHALL receive trusted IPC and application broadcasts.

#### Scenario: Trusted app IPC
- **WHEN** an app tab calls an exposed application IPC method
- **THEN** the main process SHALL validate the sender as an app tab or trusted chrome view

#### Scenario: Web page attempts app access
- **WHEN** untrusted page content attempts to use an app-only IPC method
- **THEN** the call SHALL be rejected

#### Scenario: Broadcast delivery
- **WHEN** the backend or capture state changes
- **THEN** app tabs that need live data SHALL receive the documented broadcast channels

### Requirement: Singleton app routes

Media library, settings, and downloads SHALL be singleton app routes. Reopening an already open route SHALL focus its existing tab rather than creating a duplicate.

#### Scenario: Reopen media library
- **WHEN** 媒体库 is already open and the user opens it again
- **THEN** the existing tab SHALL activate
- **AND** no second media-library tab SHALL be created

#### Scenario: Independent routes
- **WHEN** 媒体库 and 设置 are both open
- **THEN** they SHALL be separate tabs with independent views and titles

### Requirement: App tab navigation behavior

App tabs SHALL not behave like untrusted web pages in the address bar or navigation controls.

#### Scenario: Active app tab
- **WHEN** an app tab is active
- **THEN** the address bar SHALL show the app page label or be read-only
- **AND** web back/forward/stop controls SHALL be disabled or app-appropriate
- **AND** a URL entered by the user SHALL open a page tab rather than navigating the app tab

#### Scenario: App page reload
- **WHEN** the user reloads an app tab
- **THEN** the trusted app page SHALL reload without losing its route

### Requirement: App tab lifecycle and protection

App tabs SHALL be closable by the user, SHALL destroy their webContents when closed, and SHALL NOT be closable by Copilot tools.

#### Scenario: Close an app tab
- **WHEN** the user closes an app tab
- **THEN** its webContents SHALL be destroyed
- **AND** the nearest remaining tab SHALL activate

#### Scenario: Copilot tab tools
- **WHEN** Copilot lists or controls tabs
- **THEN** app tabs SHALL be excluded from its tab list and SHALL NOT be closable/activatable through AI tools

### Requirement: BrowserWindow removal

The desktop application SHALL not use secondary BrowserWindows for Options, Media Library, or the fallback library. Native save/file pickers and developer tools MAY remain OS-level exceptions.

#### Scenario: Open media library action
- **WHEN** a menu item, IPC action, or UI control requests the media library
- **THEN** the application SHALL open/focus the media-library app tab
- **AND** it SHALL NOT create `optionsWindow` or `libraryWindow`

#### Scenario: Options unavailable
- **WHEN** the built Options UI is missing
- **THEN** the app SHALL show an in-app error or fallback app tab
- **AND** it SHALL NOT spawn a second BrowserWindow

### Requirement: App tab restoration

App tabs SHALL not be silently restored as user browser pages. Browser session restore SHALL preserve user page tabs only; app tabs are reopened on demand.

#### Scenario: Restart with app tabs open
- **WHEN** the application restarts after 媒体库 or 设置 was open
- **THEN** only user page tabs SHALL be restored
- **AND** app tabs SHALL be opened again through their normal entry points
