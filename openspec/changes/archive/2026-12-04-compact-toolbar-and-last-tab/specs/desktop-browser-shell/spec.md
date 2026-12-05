## MODIFIED Requirements

### Requirement: View lifecycle and shortcuts

The application SHALL support detaching and reattaching page and section views without losing state, SHALL destroy page views explicitly when their tab is closed, SHALL replace the closed sole content page tab with a new start-page tab, and SHALL keep application shortcuts available while a content view has focus.

#### Scenario: AI-owned page tab runs in the background

- **WHEN** the copilot controls a page tab that is not active
- **THEN** that tab's content view SHALL remain alive while detached
- **AND** the user SHALL be able to activate it later without reloading the page

#### Scenario: Section view remains alive

- **WHEN** the user switches away from a section destination
- **THEN** the section view SHALL remain alive while detached
- **AND** reopening the destination SHALL show the existing view without recreating it

#### Scenario: Close a page tab

- **WHEN** a page tab is closed
- **THEN** the application SHALL destroy its webContents
- **AND** section views SHALL NOT be closed by page-tab actions

#### Scenario: Close the sole content page tab

- **WHEN** the only page tab does not show the start page
- **THEN** the tab SHALL offer a close control
- **AND** closing it SHALL open a new start-page tab and make it active

#### Scenario: Sole start-page tab

- **WHEN** the only page tab shows the start page
- **THEN** the tab SHALL NOT offer a close control
- **AND** close shortcuts SHALL leave it open

#### Scenario: Page has keyboard focus

- **WHEN** a content view has keyboard focus and the user presses an application shortcut
- **THEN** the application SHALL handle the shortcut before the page consumes it
