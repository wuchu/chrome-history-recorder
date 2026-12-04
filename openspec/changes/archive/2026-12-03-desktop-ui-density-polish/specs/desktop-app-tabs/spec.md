## MODIFIED Requirements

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
