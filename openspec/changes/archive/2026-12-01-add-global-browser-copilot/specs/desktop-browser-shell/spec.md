## MODIFIED Requirements

### Requirement: View composition

The application SHALL compose its window from a trusted application view and page content views only, and SHALL keep only one page content view attached at a time.

#### Scenario: Create the standard views

- **WHEN** the browser window is created
- **THEN** the application SHALL create a trusted UI view using the application UI partition
- **AND** it SHALL create at least one page content view using the shared web partition
- **AND** it SHALL NOT create a dedicated agent content view

#### Scenario: Resize the window

- **WHEN** the window is resized
- **THEN** the application SHALL recompute the content view bounds to the available content rectangle

#### Scenario: Switch between page tabs

- **WHEN** the user or the copilot activates a different page tab
- **THEN** the application SHALL detach the previous page content view and attach the requested page content view
- **AND** the detached view SHALL retain its page state

### Requirement: View lifecycle and shortcuts

The application SHALL support detaching and reattaching page views without losing page state, SHALL destroy views explicitly when closed, and SHALL keep application shortcuts available while a content view has focus.

#### Scenario: AI-owned tab runs in the background

- **WHEN** the copilot controls a page tab that is not active
- **THEN** that tab's content view SHALL remain alive while detached
- **AND** the user SHALL be able to activate it later without reloading the page

#### Scenario: Close a view

- **WHEN** a page tab is closed
- **THEN** the application SHALL destroy its webContents
- **AND** the last user page tab and tabs with unsaved user interaction SHALL be protected by the tab ownership rules

#### Scenario: Page has keyboard focus

- **WHEN** a content view has keyboard focus and the user presses an application shortcut
- **THEN** the application SHALL handle the shortcut before the page consumes it
