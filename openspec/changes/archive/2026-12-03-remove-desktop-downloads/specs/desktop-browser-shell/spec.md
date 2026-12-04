## ADDED Requirements

### Requirement: Web downloads use the platform save dialog

The desktop application SHALL NOT maintain an in-application download manager, download list, or download history. Downloads initiated by web content, including link downloads, context-menu save actions, and `webContents.downloadURL`, SHALL use the platform save dialog and SHALL NOT be recorded in application state.

#### Scenario: Page initiates a download

- **WHEN** a page view initiates a file download
- **THEN** the application SHALL present the platform save dialog
- **AND** the selected file SHALL be written to the chosen path
- **AND** cancelling the dialog SHALL leave no file and no download entry

#### Scenario: Context-menu save action

- **WHEN** the user chooses 保存图片 or 保存媒体 from a page context menu
- **THEN** the application SHALL present the platform save dialog for the media URL
- **AND** it SHALL NOT add an entry to any application download list

#### Scenario: No download destination in the rail

- **WHEN** the user inspects the navigation rail
- **THEN** 下载 SHALL NOT be presented as a destination

## MODIFIED Requirements

### Requirement: Navigation identity and controls

The application SHALL keep the address bar in sync with the active page tab while Home is active, and SHALL hide the address bar and page-history controls while a non-Home section is active.

#### Scenario: Page navigates

- **WHEN** the active page view finishes a navigation
- **THEN** the address bar SHALL show the committed URL
- **AND** the application UI SHALL show the page title when available

#### Scenario: User submits a URL

- **WHEN** the user enters an address and confirms while a page tab is active
- **THEN** the active page tab SHALL navigate to that address

#### Scenario: A non-Home section is active

- **WHEN** the active destination is 媒体库 or 设置
- **THEN** the address bar, page-tab strip, and back/forward/reload/stop controls SHALL NOT be shown
- **AND** the section surface SHALL own its own internal controls
